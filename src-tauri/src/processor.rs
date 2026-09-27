use crate::ai::AIClient;
use crate::db::Database;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::sync::mpsc;
use tokio::sync::Mutex;
use tokio::time::sleep;

/// Maximum OpenAI requests allowed per minute.
const MAX_REQUESTS_PER_MINUTE: u32 = 10;

/// Rate-limit window.
const RATE_LIMIT_WINDOW: Duration = Duration::from_secs(60);
const MAX_RETRIES: u32 = 3;
const JOB_DELAY: Duration = Duration::from_millis(500);

/// A screenshot waiting for analysis, including its retry count.
#[derive(Debug, Clone)]
struct ProcessingJob {
    screenshot_id: String,
    file_path: String,
    retry_count: u32,
}

/// Processes screenshot analysis jobs serially with rate limiting and retries.
pub struct BackgroundProcessor {
    tx: mpsc::Sender<ProcessingJob>,
}

impl BackgroundProcessor {
    /// Creates the processor and starts its worker.
    pub fn new(db: Arc<Mutex<Database>>, app_handle: AppHandle) -> Self {
        let (tx, rx) = mpsc::channel::<ProcessingJob>(100);

        let tx_clone = tx.clone();

        tokio::spawn(async move {
            Self::worker_loop(rx, tx_clone, db, app_handle).await;
        });

        Self { tx }
    }

    /// Queues a screenshot for analysis.
    pub async fn queue_screenshot(
        &self,
        screenshot_id: String,
        file_path: String,
    ) -> Result<(), String> {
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

    async fn worker_loop(
        mut rx: mpsc::Receiver<ProcessingJob>,
        tx: mpsc::Sender<ProcessingJob>,
        db: Arc<Mutex<Database>>,
        app_handle: AppHandle,
    ) {
        tracing::info!("Background processor started");

        let mut request_times: Vec<std::time::Instant> = Vec::new();

        while let Some(job) = rx.recv().await {
            tracing::debug!("Processing screenshot job {}", job.screenshot_id);

            let now = std::time::Instant::now();
            request_times.retain(|&t| now.duration_since(t) < RATE_LIMIT_WINDOW);

            if request_times.len() >= MAX_REQUESTS_PER_MINUTE as usize {
                tracing::warn!("Rate limit reached; waiting before the next request");
                if let Some(&oldest) = request_times.first() {
                    let wait_time = RATE_LIMIT_WINDOW
                        .checked_sub(now.duration_since(oldest))
                        .unwrap_or(Duration::from_secs(1));
                    sleep(wait_time).await;
                    request_times.clear();
                }
            }

            match Self::process_screenshot(&db, &job).await {
                Ok(_) => {
                    tracing::debug!("Processed screenshot {}", job.screenshot_id);
                    request_times.push(now);

                    // Emit app-wide so the main UI can still receive the update even
                    // if window focus changed during snipping or the overlay was active.
                    if let Err(e) = app_handle.emit("screenshot-processed", &job.screenshot_id) {
                        tracing::warn!("Failed to emit screenshot-processed event: {}", e);
                    }

                    // The frontend handles desktop notifications.
                }
                Err(e) => {
                    tracing::error!("Failed to process screenshot {}: {}", job.screenshot_id, e);

                    if job.retry_count < MAX_RETRIES {
                        tracing::info!(
                            "Retrying screenshot {} (attempt {}/{})",
                            job.screenshot_id,
                            job.retry_count + 1,
                            MAX_RETRIES
                        );

                        let retry_job = ProcessingJob {
                            retry_count: job.retry_count + 1,
                            ..job
                        };

                        let backoff = Duration::from_secs(2u64.pow(retry_job.retry_count));
                        sleep(backoff).await;

                        if let Err(e) = tx.send(retry_job).await {
                            tracing::error!("Failed to re-queue job for retry: {}", e);
                        } else {
                            tracing::debug!("Re-queued screenshot job for retry");
                        }
                    } else {
                        tracing::error!(
                            "Maximum retries exceeded for screenshot {}",
                            job.screenshot_id
                        );
                    }
                }
            }

            sleep(JOB_DELAY).await;
        }

        tracing::info!("Background processor stopped");
    }

    async fn process_screenshot(
        db: &Arc<Mutex<Database>>,
        job: &ProcessingJob,
    ) -> Result<(), String> {
        let db = db.lock().await;

        // Check if screenshot is already processed (defense-in-depth)
        match db.get_screenshot_status(&job.screenshot_id).await {
            Ok(Some(status)) => {
                if status == "processed" {
                    tracing::info!(
                        "Screenshot {} already processed; skipping",
                        job.screenshot_id
                    );
                    return Ok(());
                }
                tracing::debug!("Screenshot {} status: {}", job.screenshot_id, status);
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

        let settings = db
            .get_settings()
            .await
            .map_err(|e| format!("Failed to get settings: {}", e))?;

        let api_key = match settings.openai_api_key {
            Some(key) => key,
            None => {
                tracing::debug!("Skipping screenshot processing because no API key is configured");
                return Err("No API key configured".to_string());
            }
        };

        let custom_categories = db
            .get_custom_categories()
            .await
            .map_err(|e| format!("Failed to get custom categories: {}", e))?;

        let task_creating_categories = db
            .get_task_creating_categories()
            .await
            .map_err(|e| format!("Failed to get task creating categories: {}", e))?;

        let categories: Vec<(String, String, bool)> = custom_categories
            .iter()
            .map(|c| (c.name.clone(), c.prompt.clone(), c.creates_tasks))
            .collect();

        let user_notes = db
            .get_screenshot_notes(&job.screenshot_id)
            .await
            .map_err(|e| format!("Failed to load screenshot notes: {e}"))?;

        let ai_client = AIClient::new(api_key, Some(settings.openai_model.clone()))
            .map_err(|e| format!("Failed to create AI client: {}", e))?;

        let image_path = PathBuf::from(&job.file_path);
        let result = ai_client
            .analyze_screenshot(
                &image_path,
                &categories,
                user_notes.as_deref(),
                settings.user_identifiers.as_deref(),
            )
            .await
            .map_err(|e| format!("Failed to analyze screenshot: {}", e))?;

        // Generate and store embedding for semantic search
        // Combine all relevant text: extracted_text + summary + task titles and descriptions
        if !result.extracted_text.is_empty() {
            let mut embedding_text = result.extracted_text.clone();

            if let Some(summary) = &result.summary {
                embedding_text.push('\n');
                embedding_text.push_str(summary);
            }

            for task in &result.tasks {
                embedding_text.push('\n');
                embedding_text.push_str(&task.title);
                if let Some(desc) = &task.description {
                    embedding_text.push(' ');
                    embedding_text.push_str(desc);
                }
            }

            match ai_client.generate_embedding(&embedding_text).await {
                Ok(embedding) => {
                    if let Err(e) = db
                        .store_embedding(&job.screenshot_id, &embedding, "text-embedding-3-small")
                        .await
                    {
                        tracing::warn!(
                            "Failed to store embedding for screenshot {}: {}",
                            job.screenshot_id,
                            e
                        );
                    } else {
                        tracing::debug!(
                            "Stored search embedding for screenshot {}",
                            job.screenshot_id
                        );
                    }
                }
                Err(e) => {
                    tracing::warn!(
                        "Failed to generate embedding for screenshot {}: {}",
                        job.screenshot_id,
                        e
                    );
                }
            }
        }

        db.update_screenshot_ai_results(
            &job.screenshot_id,
            &result.extracted_text,
            &result.category,
            result.title.as_deref(),
        )
        .await
        .map_err(|e| format!("Failed to update screenshot: {}", e))?;

        let should_create_tasks = task_creating_categories.contains(&result.category);

        if should_create_tasks {
            if result.tasks.is_empty() {
                tracing::debug!("No tasks extracted; creating a review task for screenshot");
                db.insert_task(
                    Some(&job.screenshot_id),
                    &format!(
                        "Review screenshot: {}",
                        job.screenshot_id.chars().take(8).collect::<String>()
                    ),
                    Some(&result.extracted_text),
                    Some(&result.category),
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
                        task.reminder_at.as_deref(),
                        task.priority,
                    )
                    .await
                    .map_err(|e| format!("Failed to insert task: {}", e))?;
                }
            }
        } else {
            tracing::debug!(
                "Category '{}' does not create tasks, skipping task creation",
                result.category
            );
        }

        Ok(())
    }
}
