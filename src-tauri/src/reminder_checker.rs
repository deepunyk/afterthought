use crate::db::{Database, Task};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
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
            // Send native notification
            Self::send_notification(&app_handle, &task)?;

            // Mark reminder as sent
            db_lock.mark_reminder_sent(&task.id).await?;

            // Emit event to frontend with task data for clickable notification
            app_handle.emit("reminder-due", &task)?;
        }

        Ok(())
    }

    fn send_notification(app_handle: &AppHandle, task: &Task) -> anyhow::Result<()> {
        use tauri_plugin_notification::NotificationExt;

        app_handle
            .notification()
            .builder()
            .title("Task Reminder")
            .body(&format!("📋 {}", task.title))
            .show()
            .map_err(|e| anyhow::anyhow!("Failed to send notification: {}", e))?;

        tracing::info!("Sent reminder notification for task: {}", task.title);

        Ok(())
    }
}
