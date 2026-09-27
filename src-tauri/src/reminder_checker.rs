use crate::db::Database;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Mutex;
use tokio::time::{interval, Duration};

pub struct ReminderChecker {
    db: Arc<Mutex<Database>>,
    app_handle: AppHandle,
}

impl ReminderChecker {
    pub fn new(db: Arc<Mutex<Database>>, app_handle: AppHandle) -> Self {
        Self { db, app_handle }
    }

    pub async fn start(&self) {
        tracing::info!("Starting reminder checker...");

        let db = self.db.clone();
        let app_handle = self.app_handle.clone();

        // Check every minute
        let mut interval = interval(Duration::from_secs(60));

        loop {
            interval.tick().await;

            if let Err(e) = Self::check_reminders(db.clone(), app_handle.clone()).await {
                tracing::error!("Error checking reminders: {}", e);
            }
        }
    }

    async fn check_reminders(
        db: Arc<Mutex<Database>>,
        app_handle: AppHandle,
    ) -> anyhow::Result<()> {
        let db_lock = db.lock().await;
        let due_tasks = db_lock.get_tasks_with_due_reminders().await?;

        if due_tasks.is_empty() {
            return Ok(());
        }

        tracing::info!("Found {} due reminders", due_tasks.len());

        for task in due_tasks {
            // Emit event to main window only (not to transient windows like snipping overlay)
            // Frontend handles desktop notification via Web Notification API for better click handling
            if let Some(main_window) = app_handle.get_webview_window("main") {
                if let Err(error) = main_window.emit("reminder-due", &task) {
                    tracing::warn!("Failed to emit reminder for task {}: {}", task.id, error);
                    continue;
                }

                db_lock.mark_reminder_sent(&task.id).await?;
            } else {
                tracing::warn!(
                    "Cannot emit reminder for task {}: main window is unavailable",
                    task.id
                );
            }
        }

        Ok(())
    }
}
