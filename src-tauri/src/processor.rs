use crate::ai::AIClient;
use crate::db::Database;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;
use tokio::sync::mpsc;
use tokio::sync::Mutex;
use tokio::time::sleep;

const MAX_REQUESTS_PER_MINUTE: u32 = 10;
const RATE_LIMIT_WINDOW: Duration = Duration::from_secs(60);

#[derive(Debug, Clone)]
pub struct ProcessingJob {
    pub screenshot_id: String,
    pub file_path: String,
    pub retry_count: u32,
}

pub struct BackgroundProcessor {
    tx: mpsc::Sender<ProcessingJob>,
}

impl BackgroundProcessor {
    pub fn new(db: Arc<Mutex<Database>>, app_handle: AppHandle) -> Self {
        let (tx, rx) = mpsc::channel::<ProcessingJob>(100);

        // Clone tx for the worker loop to use for retries
        let tx_clone = tx.clone();

        // Spawn background worker
        tokio::spawn(async move {
            Self::worker_loop(rx, tx_clone, db, app_handle).await;
        });

        Self { tx }
    }

    pub async fn queue_screenshot(&self, screenshot_id: String, file_path: String) -> Result<(), String> {
        let job = ProcessingJob {
            screenshot_id,
            file_path,
            retry_count: 0,
        };

        self.tx
            .send(job)
            .await
            .map_err(|e| format!("Failed to queue screenshot: {}", e))
    }

    async fn worker_loop(mut rx: mpsc::Receiver<ProcessingJob>, tx: mpsc::Sender<ProcessingJob>, db: Arc<Mutex<Database>>, app_handle: AppHandle) {
        tracing::info!("🤖 Background processor started");

        let mut request_times: Vec<std::time::Instant> = Vec::new();

        while let Some(job) = rx.recv().await {
            tracing::info!("📥 Processing job for screenshot: {}", job.screenshot_id);

            // Rate limiting: check if we've hit the limit
            let now = std::time::Instant::now();
            request_times.retain(|&t| now.duration_since(t) < RATE_LIMIT_WINDOW);

            if request_times.len() >= MAX_REQUESTS_PER_MINUTE as usize {
                tracing::warn!("⏸️  Rate limit reached, waiting...");
                // Wait until the oldest request is outside the window
                if let Some(&oldest) = request_times.first() {
                    let wait_time = RATE_LIMIT_WINDOW
                        .checked_sub(now.duration_since(oldest))
                        .unwrap_or(Duration::from_secs(1));
                    sleep(wait_time).await;
                    request_times.clear();
                }
            }

            // Process the screenshot
            match Self::process_screenshot(&db, &job).await {
                Ok(_) => {
                    tracing::info!("✅ Successfully processed screenshot: {}", job.screenshot_id);
                    request_times.push(now);

                    // Emit event to frontend to refresh
                    if let Err(e) = app_handle.emit("screenshot-processed", &job.screenshot_id) {
                        tracing::warn!("Failed to emit screenshot-processed event: {}", e);
                    }

                    // Get screenshot details for notification
                    let db_lock = db.lock().await;

                    // Query screenshot details (category and extracted text)
                    let screenshot_result: Result<Option<(Option<String>, Option<String>)>, _> = sqlx::query_as(
                        "SELECT category, extracted_text FROM screenshots WHERE id = ?"
                    )
                    .bind(&job.screenshot_id)
                    .fetch_optional(db_lock.get_pool())
                    .await;

                    // Get first task title and count
                    let tasks_result: Result<Vec<String>, _> = sqlx::query_scalar(
                        "SELECT title FROM tasks WHERE screenshot_id = ? ORDER BY priority DESC, created_at ASC LIMIT 3"
                    )
                    .bind(&job.screenshot_id)
                    .fetch_all(db_lock.get_pool())
                    .await;

                    drop(db_lock);

                    // Send desktop notification with details
                    match (screenshot_result, tasks_result) {
                        (Ok(Some((category, _extracted_text))), Ok(tasks)) => {
                            let category_text = category.as_deref().unwrap_or("uncategorized");

                            let (title, body) = if tasks.is_empty() {
                                (
                                    format!("Screenshot categorized as {}", category_text),
                                    "No tasks extracted".to_string()
                                )
                            } else if tasks.len() == 1 {
                                (
                                    tasks[0].clone(),
                                    format!("Category: {}", category_text)
                                )
                            } else {
                                (
                                    format!("{} tasks extracted", tasks.len()),
                                    format!("Category: {} | First task: {}", category_text, tasks[0])
                                )
                            };

                            if let Err(e) = app_handle.notification()
                                .builder()
                                .title(&title)
                                .body(body)
                                .show() {
                                tracing::warn!("Failed to send desktop notification: {}", e);
                            }
                        }
                        _ => {
                            if let Err(e) = app_handle.notification()
                                .builder()
                                .title("Screenshot Processed")
                                .body("Screenshot processed successfully")
                                .show() {
                                tracing::warn!("Failed to send desktop notification: {}", e);
                            }
                        }
                    }
                }
                Err(e) => {
                    tracing::error!("❌ Failed to process screenshot {}: {}", job.screenshot_id, e);

                    // Retry logic (max 3 retries)
                    if job.retry_count < 3 {
                        tracing::info!("🔄 Retrying screenshot {} (attempt {}/3)", job.screenshot_id, job.retry_count + 1);

                        let retry_job = ProcessingJob {
                            retry_count: job.retry_count + 1,
                            ..job
                        };

                        // Wait before retrying (exponential backoff)
                        let backoff = Duration::from_secs(2u64.pow(retry_job.retry_count));
                        sleep(backoff).await;

                        // Re-queue the job
                        if let Err(e) = tx.send(retry_job).await {
                            tracing::error!("Failed to re-queue job for retry: {}", e);
                        } else {
                            tracing::info!("✓ Successfully re-queued job for retry");
                        }
                    } else {
                        tracing::error!("💔 Max retries exceeded for screenshot: {}", job.screenshot_id);
                    }
                }
            }

            // Small delay between jobs to be nice to the API
            sleep(Duration::from_millis(500)).await;
        }

        tracing::info!("🛑 Background processor stopped");
    }

    async fn process_screenshot(db: &Arc<Mutex<Database>>, job: &ProcessingJob) -> Result<(), String> {
        let db = db.lock().await;

        // Check if screenshot is already processed (defense-in-depth)
        match db.get_screenshot_status(&job.screenshot_id).await {
            Ok(Some(status)) => {
                if status == "processed" {
                    tracing::info!("⏭️  Screenshot {} already processed, skipping", job.screenshot_id);
                    return Ok(());
                }
                tracing::info!("Screenshot {} status: {}", job.screenshot_id, status);
            }
            Ok(None) => {
                tracing::warn!("Screenshot {} not found in database", job.screenshot_id);
                return Err("Screenshot not found".to_string());
            }
            Err(e) => {
                tracing::error!("Failed to check screenshot status: {}", e);
                return Err(format!("Failed to check screenshot status: {}", e));
            }
        }

        // Get API key from settings
        let settings = db
            .get_settings()
            .await
            .map_err(|e| format!("Failed to get settings: {}", e))?;

        let api_key = match settings.openai_api_key {
            Some(key) => key,
            None => {
                tracing::info!("⏭️  Skipping processing - no API key configured");
                return Err("No API key configured".to_string());
            }
        };

        // Get custom categories
        let custom_categories = db
            .get_custom_categories()
            .await
            .map_err(|e| format!("Failed to get custom categories: {}", e))?;

        // Get task-creating categories
        let task_creating_categories = db
            .get_task_creating_categories()
            .await
            .map_err(|e| format!("Failed to get task creating categories: {}", e))?;

        // Convert to format needed by AI client
        let categories: Vec<(String, String, bool)> = custom_categories.iter()
            .map(|c| (c.name.clone(), c.prompt.clone(), c.creates_tasks))
            .collect();

        // Get user notes for this screenshot (if any)
        let user_notes = db.get_screenshot_notes(&job.screenshot_id)
            .await
            .ok()
            .flatten();

        // Create AI client
        let ai_client = AIClient::new(api_key)
            .map_err(|e| format!("Failed to create AI client: {}", e))?;

        // Analyze screenshot with user notes
        let image_path = PathBuf::from(&job.file_path);
        let result = ai_client
            .analyze_screenshot(&image_path, &categories, user_notes.as_deref())
            .await
            .map_err(|e| format!("Failed to analyze screenshot: {}", e))?;

        // Generate and store embedding for semantic search
        // Combine all relevant text: extracted_text + summary + task titles and descriptions
        if !result.extracted_text.is_empty() {
            let mut embedding_text = result.extracted_text.clone();

            // Add summary if available
            if let Some(summary) = &result.summary {
                embedding_text.push_str("\n");
                embedding_text.push_str(summary);
            }

            // Add task titles and descriptions
            for task in &result.tasks {
                embedding_text.push_str("\n");
                embedding_text.push_str(&task.title);
                if let Some(desc) = &task.description {
                    embedding_text.push_str(" ");
                    embedding_text.push_str(desc);
                }
            }

            match ai_client.generate_embedding(&embedding_text).await {
                Ok(embedding) => {
                    if let Err(e) = db.store_embedding(&job.screenshot_id, &embedding, "text-embedding-3-small").await {
                        tracing::warn!("Failed to store embedding for screenshot {}: {}", job.screenshot_id, e);
                    } else {
                        tracing::info!("✨ Stored embedding for screenshot {}", job.screenshot_id);
                    }
                }
                Err(e) => {
                    tracing::warn!("Failed to generate embedding for screenshot {}: {}", job.screenshot_id, e);
                }
            }
        }

        // Update screenshot with AI results
        db.update_screenshot_ai_results(
            &job.screenshot_id,
            &result.extracted_text,
            &result.category,
        )
        .await
        .map_err(|e| format!("Failed to update screenshot: {}", e))?;

        // Insert tasks only if the category creates tasks
        let should_create_tasks = task_creating_categories.contains(&result.category);

        if should_create_tasks {
            if result.tasks.is_empty() {
                tracing::info!("No tasks extracted, creating default task for screenshot");
                db.insert_task(
                    Some(&job.screenshot_id),
                    &format!("Review screenshot: {}", job.screenshot_id.chars().take(8).collect::<String>()),
                    Some(&result.extracted_text),
                    Some(&result.category),
                    Some(0.5),
                )
                .await
                .map_err(|e| format!("Failed to insert default task: {}", e))?;
            } else {
                for task in &result.tasks {
                    db.insert_task_with_reminder_and_priority(
                        Some(&job.screenshot_id),
                        &task.title,
                        task.description.as_deref(),
                        Some(&result.category),
                        Some(task.confidence),
                        task.reminder_at.as_deref(),
                        task.priority,
                    )
                    .await
                    .map_err(|e| format!("Failed to insert task: {}", e))?;
                }
            }
        } else {
            tracing::info!("Category '{}' does not create tasks, skipping task creation", result.category);
        }

        Ok(())
    }
}
