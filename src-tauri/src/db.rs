use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use sqlx::{sqlite::SqlitePoolOptions, Row, SqlitePool};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    pub id: i64,
    pub openai_api_key: Option<String>,
    pub watched_folders: String,
    pub auto_process: bool,
    pub notifications_enabled: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Screenshot {
    pub id: String,
    pub file_path: String,
    pub filename: String,
    pub file_size_bytes: Option<i64>,
    pub taken_at: String,
    pub status: String,
    pub extracted_text: Option<String>,
    pub category: Option<String>,
    pub source: String,
    pub user_notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub screenshot_id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub category: Option<String>,
    pub due_date: Option<String>,
    pub status: String,
    pub completed_at: Option<String>,
    pub priority: i64,
    pub ai_confidence: Option<f64>,
    pub ai_extracted: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomCategory {
    pub id: i64,
    pub name: String,
    pub prompt: String,
    pub creates_tasks: bool,
    pub created_at: String,
    pub updated_at: String,
}

pub struct Database {
    pool: SqlitePool,
}

impl Database {
    pub async fn new() -> Result<Self> {
        let db_path = Self::get_db_path()?;

        // Create parent directory if it doesn't exist
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)
                .context("Failed to create database directory")?;
        }

        let db_url = format!("sqlite:{}?mode=rwc", db_path.display());

        let pool = SqlitePoolOptions::new()
            .max_connections(5)
            .connect(&db_url)
            .await
            .context("Failed to connect to database")?;

        // Run migrations
        Self::run_migrations(&pool).await?;

        Ok(Self { pool })
    }

    fn get_db_path() -> Result<PathBuf> {
        let app_data = dirs::config_dir()
            .context("Failed to get config directory")?
            .join("com.afterthought.app");

        Ok(app_data.join("afterthought.db"))
    }

    async fn run_migrations(pool: &SqlitePool) -> Result<()> {
        tracing::info!("Running database migrations...");

        // Enable WAL mode for better concurrency
        sqlx::query("PRAGMA journal_mode=WAL")
            .execute(pool)
            .await?;

        sqlx::query("PRAGMA foreign_keys=ON")
            .execute(pool)
            .await?;

        // Create settings table
        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                openai_api_key TEXT,
                openai_model TEXT DEFAULT 'gpt-4o',
                watched_folders TEXT DEFAULT '[]',
                auto_process BOOLEAN DEFAULT TRUE,
                batch_size INTEGER DEFAULT 5,
                notifications_enabled BOOLEAN DEFAULT TRUE,
                notification_sound BOOLEAN DEFAULT TRUE,
                default_category TEXT DEFAULT 'other',
                theme TEXT DEFAULT 'light',
                timeline_view TEXT DEFAULT 'grid',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
            "#,
        )
        .execute(pool)
        .await?;

        // Initialize settings if not exists
        sqlx::query("INSERT OR IGNORE INTO settings (id) VALUES (1)")
            .execute(pool)
            .await?;

        // Create screenshots table
        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS screenshots (
                id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
                file_path TEXT NOT NULL UNIQUE,
                filename TEXT NOT NULL,
                file_size_bytes INTEGER,
                file_format TEXT,
                taken_at TEXT NOT NULL,
                uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP,
                processed_at TEXT,
                extracted_text TEXT,
                category TEXT CHECK(category IN ('work', 'personal', 'reference', 'idea', 'other')),
                ai_summary TEXT,
                entities TEXT,
                sentiment TEXT CHECK(sentiment IN ('positive', 'neutral', 'negative')),
                urgency_score INTEGER CHECK(urgency_score BETWEEN 1 AND 5),
                confidence_score REAL,
                status TEXT DEFAULT 'pending_ai' CHECK(status IN ('pending_ai', 'processing', 'processed', 'error')),
                error_message TEXT,
                retry_count INTEGER DEFAULT 0,
                is_archived BOOLEAN DEFAULT FALSE,
                is_favorited BOOLEAN DEFAULT FALSE,
                user_notes TEXT,
                device_type TEXT,
                screen_resolution TEXT,
                source TEXT DEFAULT 'initial_scan' CHECK(source IN ('watcher', 'initial_scan', 'manual')),
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
            "#,
        )
        .execute(pool)
        .await?;

        // Create indexes
        sqlx::query("CREATE INDEX IF NOT EXISTS idx_screenshots_taken_at ON screenshots(taken_at DESC)")
            .execute(pool)
            .await?;

        sqlx::query("CREATE INDEX IF NOT EXISTS idx_screenshots_status ON screenshots(status) WHERE status != 'processed'")
            .execute(pool)
            .await?;

        // Migration: Add source column if it doesn't exist (for existing databases)
        let column_exists: bool = sqlx::query_scalar(
            "SELECT COUNT(*) > 0 FROM pragma_table_info('screenshots') WHERE name='source'"
        )
        .fetch_one(pool)
        .await?;

        if !column_exists {
            tracing::info!("Adding 'source' column to existing screenshots table");
            sqlx::query(
                r#"
                ALTER TABLE screenshots
                ADD COLUMN source TEXT DEFAULT 'initial_scan' CHECK(source IN ('watcher', 'initial_scan', 'manual'))
                "#
            )
            .execute(pool)
            .await?;
            tracing::info!("Successfully added 'source' column");
        }

        // Create tasks table
        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
                screenshot_id TEXT REFERENCES screenshots(id) ON DELETE SET NULL,
                title TEXT NOT NULL,
                description TEXT,
                category TEXT,
                due_date TEXT,
                reminder_at TEXT,
                reminder_sent BOOLEAN DEFAULT FALSE,
                status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'done', 'archived')),
                completed_at TEXT,
                priority INTEGER DEFAULT 0 CHECK(priority BETWEEN 0 AND 3),
                ai_confidence REAL,
                ai_extracted BOOLEAN DEFAULT FALSE,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
            "#,
        )
        .execute(pool)
        .await?;

        // Create task indexes
        sqlx::query("CREATE INDEX IF NOT EXISTS idx_tasks_screenshot ON tasks(screenshot_id)")
            .execute(pool)
            .await?;

        sqlx::query("CREATE INDEX IF NOT EXISTS idx_tasks_status_due ON tasks(status, due_date) WHERE status = 'pending'")
            .execute(pool)
            .await?;

        // Create custom_categories table
        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS custom_categories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                prompt TEXT NOT NULL,
                creates_tasks BOOLEAN DEFAULT FALSE,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
            "#,
        )
        .execute(pool)
        .await?;

        // Insert default categories if table is empty
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM custom_categories")
            .fetch_one(pool)
            .await?;

        if count == 0 {
            // Insert default categories with their prompts
            let default_categories = vec![
                ("work", "Work-related content including emails, documents, meetings, professional tasks, deadlines, project updates", true),
                ("personal", "Personal matters, appointments, reminders, shopping lists, personal goals", true),
                ("reference", "Information to save for later, documentation, tutorials, guides, research material", false),
                ("idea", "Creative ideas, brainstorming notes, future project concepts, inspirational content", false),
                ("other", "General content that doesn't fit other categories", false),
            ];

            for (name, prompt, creates_tasks) in default_categories {
                sqlx::query(
                    r#"
                    INSERT INTO custom_categories (name, prompt, creates_tasks)
                    VALUES (?, ?, ?)
                    "#
                )
                .bind(name)
                .bind(prompt)
                .bind(creates_tasks)
                .execute(pool)
                .await?;
            }

            tracing::info!("Inserted default custom categories");
        }

        // Create embeddings table for semantic search
        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS screenshot_embeddings (
                id TEXT PRIMARY KEY,
                screenshot_id TEXT NOT NULL REFERENCES screenshots(id) ON DELETE CASCADE,
                embedding_model TEXT NOT NULL DEFAULT 'text-embedding-3-small',
                embedding_data TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
            "#,
        )
        .execute(pool)
        .await?;

        // Create index on screenshot_id for faster lookups
        sqlx::query("CREATE INDEX IF NOT EXISTS idx_embeddings_screenshot ON screenshot_embeddings(screenshot_id)")
            .execute(pool)
            .await?;

        tracing::info!("Database migrations completed successfully");

        Ok(())
    }

    pub async fn get_settings(&self) -> Result<Settings> {
        let settings = sqlx::query_as!(
            Settings,
            r#"
            SELECT id, openai_api_key, watched_folders,
                   auto_process as "auto_process: bool",
                   notifications_enabled as "notifications_enabled: bool",
                   created_at, updated_at
            FROM settings WHERE id = 1
            "#
        )
        .fetch_one(&self.pool)
        .await
        .context("Failed to fetch settings")?;

        Ok(settings)
    }

    pub async fn update_settings(&self, api_key: Option<String>, watched_folders: Option<String>) -> Result<()> {
        let mut query = String::from("UPDATE settings SET ");
        let mut updates = Vec::new();

        if api_key.is_some() {
            updates.push("openai_api_key = ?");
        }
        if watched_folders.is_some() {
            updates.push("watched_folders = ?");
        }

        if updates.is_empty() {
            return Ok(());
        }

        query.push_str(&updates.join(", "));
        query.push_str(", updated_at = CURRENT_TIMESTAMP WHERE id = 1");

        let mut sql_query = sqlx::query(&query);

        if let Some(key) = api_key {
            sql_query = sql_query.bind(key);
        }
        if let Some(folders) = watched_folders {
            sql_query = sql_query.bind(folders);
        }

        sql_query.execute(&self.pool).await?;

        Ok(())
    }

    /// Insert a screenshot, returning (id, was_newly_inserted)
    pub async fn insert_screenshot(&self, file_path: &str, filename: &str, file_size: Option<i64>, source: &str) -> Result<(String, bool)> {
        // First check if screenshot already exists
        let existing: Option<String> = sqlx::query_scalar(
            "SELECT id FROM screenshots WHERE file_path = ?"
        )
        .bind(file_path)
        .fetch_optional(&self.pool)
        .await?;

        if let Some(existing_id) = existing {
            // Update the source if it's being detected by watcher
            if source == "watcher" {
                sqlx::query(
                    r#"
                    UPDATE screenshots
                    SET source = ?,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                    "#
                )
                .bind(source)
                .bind(&existing_id)
                .execute(&self.pool)
                .await?;

                tracing::info!("Updated screenshot source: {} ({}) [source: {}]", filename, existing_id, source);
            }
            return Ok((existing_id, false)); // Return existing ID and false (not newly inserted)
        }

        // Insert new screenshot
        let id = uuid::Uuid::new_v4().to_string();
        let taken_at = chrono::Utc::now().to_rfc3339();

        sqlx::query(
            r#"
            INSERT INTO screenshots (id, file_path, filename, file_size_bytes, taken_at, status, device_type, source)
            VALUES (?, ?, ?, ?, ?, 'pending_ai', 'windows', ?)
            "#
        )
        .bind(&id)
        .bind(file_path)
        .bind(filename)
        .bind(file_size)
        .bind(&taken_at)
        .bind(source)
        .execute(&self.pool)
        .await
        .context("Failed to insert screenshot")?;

        tracing::info!("Inserted screenshot: {} ({}) [source: {}]", filename, id, source);

        Ok((id, true)) // Return new ID and true (newly inserted)
    }

    pub async fn get_screenshots(&self, limit: i64, offset: i64) -> Result<Vec<Screenshot>> {
        let rows = sqlx::query(
            r#"
            SELECT id, file_path, filename, file_size_bytes, taken_at, status,
                   extracted_text, category, source, user_notes, created_at
            FROM screenshots
            WHERE NOT is_archived AND source = 'watcher'
            ORDER BY taken_at DESC
            LIMIT ? OFFSET ?
            "#
        )
        .bind(limit)
        .bind(offset)
        .fetch_all(&self.pool)
        .await
        .context("Failed to fetch screenshots")?;

        let screenshots: Vec<Screenshot> = rows.iter().map(|row| Screenshot {
            id: row.get("id"),
            file_path: row.get("file_path"),
            filename: row.get("filename"),
            file_size_bytes: row.get("file_size_bytes"),
            taken_at: row.get("taken_at"),
            status: row.get("status"),
            extracted_text: row.get("extracted_text"),
            category: row.get("category"),
            source: row.get("source"),
            user_notes: row.get("user_notes"),
            created_at: row.get("created_at"),
        }).collect();

        Ok(screenshots)
    }

    pub async fn update_screenshot_ai_results(
        &self,
        screenshot_id: &str,
        extracted_text: &str,
        category: &str,
    ) -> Result<()> {
        sqlx::query(
            r#"
            UPDATE screenshots
            SET extracted_text = ?,
                category = ?,
                status = 'processed',
                processed_at = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            "#
        )
        .bind(extracted_text)
        .bind(category)
        .bind(screenshot_id)
        .execute(&self.pool)
        .await
        .context("Failed to update screenshot AI results")?;

        Ok(())
    }

    pub async fn get_pending_screenshots(&self, limit: i64) -> Result<Vec<Screenshot>> {
        let rows = sqlx::query(
            r#"
            SELECT id, file_path, filename, file_size_bytes, taken_at, status,
                   extracted_text, category, source, user_notes, created_at
            FROM screenshots
            WHERE status = 'pending_ai' AND source = 'watcher'
            ORDER BY taken_at DESC
            LIMIT ?
            "#
        )
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .context("Failed to fetch pending screenshots")?;

        let screenshots: Vec<Screenshot> = rows.iter().map(|row| Screenshot {
            id: row.get("id"),
            file_path: row.get("file_path"),
            filename: row.get("filename"),
            file_size_bytes: row.get("file_size_bytes"),
            taken_at: row.get("taken_at"),
            status: row.get("status"),
            extracted_text: row.get("extracted_text"),
            category: row.get("category"),
            source: row.get("source"),
            user_notes: row.get("user_notes"),
            created_at: row.get("created_at"),
        }).collect();

        Ok(screenshots)
    }

    pub async fn insert_task(
        &self,
        screenshot_id: Option<&str>,
        title: &str,
        description: Option<&str>,
        category: Option<&str>,
        ai_confidence: Option<f64>,
    ) -> Result<String> {
        let id = uuid::Uuid::new_v4().to_string();

        sqlx::query!(
            r#"
            INSERT INTO tasks (id, screenshot_id, title, description, category, ai_confidence, ai_extracted)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            "#,
            id,
            screenshot_id,
            title,
            description,
            category,
            ai_confidence,
            true
        )
        .execute(&self.pool)
        .await
        .context("Failed to insert task")?;

        tracing::info!("Inserted task: {} ({})", title, id);

        Ok(id)
    }

    pub async fn get_tasks(&self, status: Option<&str>, limit: i64, offset: i64) -> Result<Vec<Task>> {
        let tasks = if let Some(status_filter) = status {
            sqlx::query_as!(
                Task,
                r#"
                SELECT id as "id!", screenshot_id, title as "title!", description, category, due_date,
                       status as "status!", completed_at, priority as "priority!", ai_confidence,
                       ai_extracted as "ai_extracted: bool", created_at as "created_at!"
                FROM tasks
                WHERE status = ?
                ORDER BY priority DESC, created_at DESC
                LIMIT ? OFFSET ?
                "#,
                status_filter,
                limit,
                offset
            )
            .fetch_all(&self.pool)
            .await
            .context("Failed to fetch tasks")?
        } else {
            sqlx::query_as!(
                Task,
                r#"
                SELECT id as "id!", screenshot_id, title as "title!", description, category, due_date,
                       status as "status!", completed_at, priority as "priority!", ai_confidence,
                       ai_extracted as "ai_extracted: bool", created_at as "created_at!"
                FROM tasks
                ORDER BY priority DESC, created_at DESC
                LIMIT ? OFFSET ?
                "#,
                limit,
                offset
            )
            .fetch_all(&self.pool)
            .await
            .context("Failed to fetch tasks")?
        };

        Ok(tasks)
    }

    pub async fn update_task_status(&self, task_id: &str, status: &str) -> Result<()> {
        sqlx::query!(
            r#"
            UPDATE tasks
            SET status = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            "#,
            status,
            task_id
        )
        .execute(&self.pool)
        .await
        .context("Failed to update task status")?;

        Ok(())
    }

    pub async fn delete_screenshot(&self, screenshot_id: &str) -> Result<()> {
        sqlx::query(
            r#"
            DELETE FROM screenshots
            WHERE id = ?
            "#
        )
        .bind(screenshot_id)
        .execute(&self.pool)
        .await
        .context("Failed to delete screenshot")?;

        tracing::info!("Deleted screenshot: {}", screenshot_id);

        Ok(())
    }

    pub async fn delete_screenshots(&self, screenshot_ids: &[String]) -> Result<usize> {
        let mut count = 0;
        for id in screenshot_ids {
            if self.delete_screenshot(id).await.is_ok() {
                count += 1;
            }
        }
        Ok(count)
    }

    pub async fn delete_task(&self, task_id: &str) -> Result<()> {
        sqlx::query!(
            r#"
            DELETE FROM tasks
            WHERE id = ?
            "#,
            task_id
        )
        .execute(&self.pool)
        .await
        .context("Failed to delete task")?;

        tracing::info!("Deleted task: {}", task_id);

        Ok(())
    }

    pub async fn delete_tasks(&self, task_ids: &[String]) -> Result<usize> {
        let mut count = 0;
        for id in task_ids {
            if self.delete_task(id).await.is_ok() {
                count += 1;
            }
        }
        Ok(count)
    }

    // Custom Categories methods
    pub async fn get_custom_categories(&self) -> Result<Vec<CustomCategory>> {
        let rows = sqlx::query(
            r#"
            SELECT id, name, prompt, creates_tasks, created_at, updated_at
            FROM custom_categories
            ORDER BY name ASC
            "#
        )
        .fetch_all(&self.pool)
        .await
        .context("Failed to fetch custom categories")?;

        let categories: Vec<CustomCategory> = rows.iter().map(|row| {
            CustomCategory {
                id: row.get("id"),
                name: row.get("name"),
                prompt: row.get("prompt"),
                creates_tasks: row.get("creates_tasks"),
                created_at: row.get("created_at"),
                updated_at: row.get("updated_at"),
            }
        }).collect();

        Ok(categories)
    }

    pub async fn add_custom_category(
        &self,
        name: &str,
        prompt: &str,
        creates_tasks: bool,
    ) -> Result<i64> {
        let result = sqlx::query(
            r#"
            INSERT INTO custom_categories (name, prompt, creates_tasks)
            VALUES (?, ?, ?)
            "#
        )
        .bind(name)
        .bind(prompt)
        .bind(creates_tasks)
        .execute(&self.pool)
        .await
        .context("Failed to insert custom category")?;

        tracing::info!("Added custom category: {}", name);

        Ok(result.last_insert_rowid())
    }

    pub async fn update_custom_category(
        &self,
        id: i64,
        name: &str,
        prompt: &str,
        creates_tasks: bool,
    ) -> Result<()> {
        sqlx::query(
            r#"
            UPDATE custom_categories
            SET name = ?,
                prompt = ?,
                creates_tasks = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            "#
        )
        .bind(name)
        .bind(prompt)
        .bind(creates_tasks)
        .bind(id)
        .execute(&self.pool)
        .await
        .context("Failed to update custom category")?;

        tracing::info!("Updated custom category: {} (id: {})", name, id);

        Ok(())
    }

    pub async fn delete_custom_category(&self, id: i64) -> Result<()> {
        sqlx::query(
            r#"
            DELETE FROM custom_categories
            WHERE id = ?
            "#
        )
        .bind(id)
        .execute(&self.pool)
        .await
        .context("Failed to delete custom category")?;

        tracing::info!("Deleted custom category id: {}", id);

        Ok(())
    }

    pub async fn get_task_creating_categories(&self) -> Result<Vec<String>> {
        let categories: Vec<String> = sqlx::query_scalar(
            r#"
            SELECT name
            FROM custom_categories
            WHERE creates_tasks = TRUE
            ORDER BY name ASC
            "#
        )
        .fetch_all(&self.pool)
        .await
        .context("Failed to fetch task creating categories")?;

        Ok(categories)
    }

    /// Get the status of a screenshot by ID
    pub async fn get_screenshot_status(&self, screenshot_id: &str) -> Result<Option<String>> {
        let status: Option<String> = sqlx::query_scalar(
            "SELECT status FROM screenshots WHERE id = ?"
        )
        .bind(screenshot_id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(status)
    }

    /// Get access to the database pool for custom queries
    pub fn get_pool(&self) -> &SqlitePool {
        &self.pool
    }

    /// Create a new task (manually, not AI-extracted)
    pub async fn create_task(
        &self,
        screenshot_id: Option<&str>,
        title: &str,
        description: Option<&str>,
        category: Option<&str>,
        due_date: Option<&str>,
        priority: i64,
    ) -> Result<String> {
        let id = uuid::Uuid::new_v4().to_string();

        sqlx::query!(
            r#"
            INSERT INTO tasks (id, screenshot_id, title, description, category, due_date, priority, ai_extracted)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            "#,
            id,
            screenshot_id,
            title,
            description,
            category,
            due_date,
            priority,
            false
        )
        .execute(&self.pool)
        .await
        .context("Failed to create task")?;

        tracing::info!("Created task: {} ({})", title, id);

        Ok(id)
    }

    /// Update an existing task
    pub async fn update_task(
        &self,
        task_id: &str,
        title: Option<&str>,
        description: Option<&str>,
        category: Option<&str>,
        due_date: Option<&str>,
        priority: Option<i64>,
        status: Option<&str>,
    ) -> Result<()> {
        let mut updates = Vec::new();

        if title.is_some() {
            updates.push("title = ?");
        }
        if description.is_some() {
            updates.push("description = ?");
        }
        if category.is_some() {
            updates.push("category = ?");
        }
        if due_date.is_some() {
            updates.push("due_date = ?");
        }
        if priority.is_some() {
            updates.push("priority = ?");
        }
        if status.is_some() {
            updates.push("status = ?");
        }

        if updates.is_empty() {
            return Ok(());
        }

        let mut query = String::from("UPDATE tasks SET ");
        query.push_str(&updates.join(", "));
        query.push_str(", updated_at = CURRENT_TIMESTAMP WHERE id = ?");

        let mut sql_query = sqlx::query(&query);

        if let Some(t) = title {
            sql_query = sql_query.bind(t);
        }
        if let Some(d) = description {
            sql_query = sql_query.bind(d);
        }
        if let Some(c) = category {
            sql_query = sql_query.bind(c);
        }
        if let Some(dd) = due_date {
            sql_query = sql_query.bind(dd);
        }
        if let Some(p) = priority {
            sql_query = sql_query.bind(p);
        }
        if let Some(s) = status {
            sql_query = sql_query.bind(s);
        }
        sql_query = sql_query.bind(task_id);

        sql_query.execute(&self.pool).await?;

        tracing::info!("Updated task: {}", task_id);

        Ok(())
    }

    /// Update screenshot notes
    pub async fn update_screenshot_notes(
        &self,
        screenshot_id: &str,
        notes: &str,
    ) -> Result<()> {
        sqlx::query(
            r#"
            UPDATE screenshots
            SET user_notes = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            "#
        )
        .bind(notes)
        .bind(screenshot_id)
        .execute(&self.pool)
        .await
        .context("Failed to update screenshot notes")?;

        tracing::info!("Updated notes for screenshot: {}", screenshot_id);

        Ok(())
    }

    /// Get screenshot notes
    pub async fn get_screenshot_notes(&self, screenshot_id: &str) -> Result<Option<String>> {
        let notes: Option<String> = sqlx::query_scalar(
            "SELECT user_notes FROM screenshots WHERE id = ?"
        )
        .bind(screenshot_id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(notes)
    }

    /// Store embedding for a screenshot
    pub async fn store_embedding(
        &self,
        screenshot_id: &str,
        embedding: &[f32],
        model: &str,
    ) -> Result<()> {
        let id = uuid::Uuid::new_v4().to_string();

        // Convert embedding to JSON string
        let embedding_json = serde_json::to_string(embedding)
            .context("Failed to serialize embedding")?;

        // Delete existing embedding if present
        sqlx::query("DELETE FROM screenshot_embeddings WHERE screenshot_id = ?")
            .bind(screenshot_id)
            .execute(&self.pool)
            .await?;

        // Insert new embedding
        sqlx::query(
            r#"
            INSERT INTO screenshot_embeddings (id, screenshot_id, embedding_model, embedding_data)
            VALUES (?, ?, ?, ?)
            "#
        )
        .bind(&id)
        .bind(screenshot_id)
        .bind(model)
        .bind(&embedding_json)
        .execute(&self.pool)
        .await
        .context("Failed to store embedding")?;

        tracing::info!("Stored embedding for screenshot: {}", screenshot_id);

        Ok(())
    }

    /// Get embedding for a screenshot
    pub async fn get_embedding(&self, screenshot_id: &str) -> Result<Option<Vec<f32>>> {
        let embedding_json: Option<String> = sqlx::query_scalar(
            "SELECT embedding_data FROM screenshot_embeddings WHERE screenshot_id = ?"
        )
        .bind(screenshot_id)
        .fetch_optional(&self.pool)
        .await?;

        if let Some(json) = embedding_json {
            let embedding: Vec<f32> = serde_json::from_str(&json)
                .context("Failed to deserialize embedding")?;
            Ok(Some(embedding))
        } else {
            Ok(None)
        }
    }

    /// Search screenshots by similarity to query embedding
    pub async fn search_by_embedding(&self, query_embedding: &[f32], limit: i64) -> Result<Vec<Screenshot>> {
        // Get all screenshots with embeddings
        let rows = sqlx::query(
            r#"
            SELECT s.id, s.file_path, s.filename, s.file_size_bytes, s.taken_at, s.status,
                   s.extracted_text, s.category, s.source, s.user_notes, s.created_at,
                   e.embedding_data
            FROM screenshots s
            INNER JOIN screenshot_embeddings e ON s.id = e.screenshot_id
            WHERE NOT s.is_archived AND s.source = 'watcher' AND s.status = 'processed'
            "#
        )
        .fetch_all(&self.pool)
        .await
        .context("Failed to fetch screenshots with embeddings")?;

        // Calculate cosine similarity for each screenshot
        let mut results: Vec<(Screenshot, f32)> = Vec::new();

        for row in rows {
            let screenshot = Screenshot {
                id: row.get("id"),
                file_path: row.get("file_path"),
                filename: row.get("filename"),
                file_size_bytes: row.get("file_size_bytes"),
                taken_at: row.get("taken_at"),
                status: row.get("status"),
                extracted_text: row.get("extracted_text"),
                category: row.get("category"),
                source: row.get("source"),
                user_notes: row.get("user_notes"),
                created_at: row.get("created_at"),
            };

            let embedding_json: String = row.get("embedding_data");
            if let Ok(embedding) = serde_json::from_str::<Vec<f32>>(&embedding_json) {
                let similarity = cosine_similarity(query_embedding, &embedding);
                results.push((screenshot, similarity));
            }
        }

        // Sort by similarity (highest first)
        results.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));

        // Return top N results
        let screenshots: Vec<Screenshot> = results
            .into_iter()
            .take(limit as usize)
            .map(|(screenshot, _)| screenshot)
            .collect();

        Ok(screenshots)
    }
}

/// Calculate cosine similarity between two vectors
fn cosine_similarity(a: &[f32], b: &[f32]) -> f32 {
    if a.len() != b.len() {
        return 0.0;
    }

    let dot_product: f32 = a.iter().zip(b.iter()).map(|(x, y)| x * y).sum();
    let magnitude_a: f32 = a.iter().map(|x| x * x).sum::<f32>().sqrt();
    let magnitude_b: f32 = b.iter().map(|x| x * x).sum::<f32>().sqrt();

    if magnitude_a == 0.0 || magnitude_b == 0.0 {
        return 0.0;
    }

    dot_product / (magnitude_a * magnitude_b)
}
