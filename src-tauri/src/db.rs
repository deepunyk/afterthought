use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use sqlx::{sqlite::SqlitePoolOptions, Row, SqlitePool};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    pub id: i64,
    pub openai_api_key: Option<String>,
    pub openai_model: String,
    pub watched_folders: String,
    pub user_identifiers: Option<String>,
    pub launch_on_login: bool,
    pub auto_process: bool,
    pub notifications_enabled: bool,
    pub onboarding_completed: bool,
    pub snipping_shortcut: String,
    pub snipping_folder: Option<String>,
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
    pub title: Option<String>,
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
    pub reminder_at: Option<String>,
    pub reminder_sent: bool,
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
    pub color: String, // Hex color code like #6366f1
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
            std::fs::create_dir_all(parent).context("Failed to create database directory")?;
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
        sqlx::query("PRAGMA journal_mode=WAL").execute(pool).await?;

        sqlx::query("PRAGMA foreign_keys=ON").execute(pool).await?;

        // Create settings table
        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                openai_api_key TEXT,
                openai_model TEXT DEFAULT 'gpt-5.4-nano',
                watched_folders TEXT DEFAULT '[]',
                user_identifiers TEXT,
                launch_on_login BOOLEAN DEFAULT FALSE,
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

        // Upgrade older defaults in-place while preserving explicit newer model choices.
        sqlx::query(
            r#"
            UPDATE settings
            SET openai_model = 'gpt-5.4-nano'
            WHERE openai_model IS NULL
               OR trim(openai_model) = ''
               OR openai_model = 'gpt-5-nano'
            "#,
        )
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
                category TEXT,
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
        sqlx::query(
            "CREATE INDEX IF NOT EXISTS idx_screenshots_taken_at ON screenshots(taken_at DESC)",
        )
        .execute(pool)
        .await?;

        sqlx::query("CREATE INDEX IF NOT EXISTS idx_screenshots_status ON screenshots(status) WHERE status != 'processed'")
            .execute(pool)
            .await?;

        // Migration: Add source column if it doesn't exist (for existing databases)
        let column_exists: bool = sqlx::query_scalar(
            "SELECT COUNT(*) > 0 FROM pragma_table_info('screenshots') WHERE name='source'",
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
            // Insert default categories with their prompts (tailored for product/support/engineers)
            let default_categories = vec![
                ("bug report", "Bug reports, error messages, stack traces, debugging information, crash logs, failed test results", true),
                ("feature request", "Feature requests, product improvements, enhancement ideas, user feedback, requirements", true),
                ("support ticket", "Customer support issues, user questions, help requests, troubleshooting steps, configuration problems", true),
                ("code review", "Code snippets to review, pull requests, code feedback, implementation notes, technical discussions", true),
                ("meeting notes", "Meeting notes, action items, decisions made, team discussions, standups", true),
                ("documentation", "Technical documentation, API references, setup guides, architecture diagrams, process documentation", false),
                ("reference", "Information to save for later, tutorials, guides, research material, useful links, examples", false),
                ("other", "General content that doesn't fit other categories", false),
            ];

            for (name, prompt, creates_tasks) in default_categories {
                sqlx::query(
                    r#"
                    INSERT INTO custom_categories (name, prompt, creates_tasks)
                    VALUES (?, ?, ?)
                    "#,
                )
                .bind(name)
                .bind(prompt)
                .bind(creates_tasks)
                .execute(pool)
                .await?;
            }

            tracing::info!("Inserted default custom categories");
        }

        // Migration: Add color column to custom_categories if it doesn't exist
        let color_column_exists: bool = sqlx::query_scalar(
            "SELECT COUNT(*) > 0 FROM pragma_table_info('custom_categories') WHERE name='color'",
        )
        .fetch_one(pool)
        .await?;

        if !color_column_exists {
            tracing::info!("Adding 'color' column to custom_categories table");
            sqlx::query(
                r#"
                ALTER TABLE custom_categories
                ADD COLUMN color TEXT DEFAULT '#6B7280'
                "#,
            )
            .execute(pool)
            .await?;

            // Update existing categories with nice default colors
            let default_colors = vec![
                ("bug report", "#ef4444"),      // Red
                ("feature request", "#8b5cf6"), // Purple
                ("support ticket", "#f59e0b"),  // Amber
                ("code review", "#3b82f6"),     // Blue
                ("meeting notes", "#10b981"),   // Green
                ("documentation", "#6366f1"),   // Indigo
                ("reference", "#06b6d4"),       // Cyan
                ("other", "#6b7280"),           // Gray
            ];

            for (name, color) in default_colors {
                sqlx::query("UPDATE custom_categories SET color = ? WHERE name = ?")
                    .bind(color)
                    .bind(name)
                    .execute(pool)
                    .await
                    .ok(); // Ignore errors if category doesn't exist
            }

            tracing::info!("Successfully added 'color' column and updated default colors");
        }

        // Migration: Add onboarding_completed column to settings if it doesn't exist
        let onboarding_column_exists: bool = sqlx::query_scalar(
            "SELECT COUNT(*) > 0 FROM pragma_table_info('settings') WHERE name='onboarding_completed'"
        )
        .fetch_one(pool)
        .await?;

        if !onboarding_column_exists {
            tracing::info!("Adding 'onboarding_completed' column to settings table");
            sqlx::query(
                r#"
                ALTER TABLE settings
                ADD COLUMN onboarding_completed BOOLEAN DEFAULT FALSE
                "#,
            )
            .execute(pool)
            .await?;
            tracing::info!("Successfully added 'onboarding_completed' column");
        }

        // Migration: Add snipping_shortcut column to settings if it doesn't exist
        let snipping_shortcut_column_exists: bool = sqlx::query_scalar(
            "SELECT COUNT(*) > 0 FROM pragma_table_info('settings') WHERE name='snipping_shortcut'",
        )
        .fetch_one(pool)
        .await?;

        if !snipping_shortcut_column_exists {
            tracing::info!("Adding 'snipping_shortcut' column to settings table");
            sqlx::query(
                r#"
                ALTER TABLE settings
                ADD COLUMN snipping_shortcut TEXT DEFAULT 'Ctrl+Alt+S'
                "#,
            )
            .execute(pool)
            .await?;
            tracing::info!("Successfully added 'snipping_shortcut' column");
        }

        // Migration: Add title column to screenshots if it doesn't exist
        let title_column_exists: bool = sqlx::query_scalar(
            "SELECT COUNT(*) > 0 FROM pragma_table_info('screenshots') WHERE name='title'",
        )
        .fetch_one(pool)
        .await?;

        if !title_column_exists {
            tracing::info!("Adding 'title' column to screenshots table");
            sqlx::query(
                r#"
                ALTER TABLE screenshots
                ADD COLUMN title TEXT
                "#,
            )
            .execute(pool)
            .await?;
            tracing::info!("Successfully added 'title' column to screenshots");
        }

        // Migration: Add snipping_folder column to settings if it doesn't exist
        let snipping_folder_column_exists: bool = sqlx::query_scalar(
            "SELECT COUNT(*) > 0 FROM pragma_table_info('settings') WHERE name='snipping_folder'",
        )
        .fetch_one(pool)
        .await?;

        if !snipping_folder_column_exists {
            tracing::info!("Adding 'snipping_folder' column to settings table");
            sqlx::query(
                r#"
                ALTER TABLE settings
                ADD COLUMN snipping_folder TEXT
                "#,
            )
            .execute(pool)
            .await?;
            tracing::info!("Successfully added 'snipping_folder' column");
        }

        // Migration: Add user_identifiers column to settings if it doesn't exist
        let user_identifiers_column_exists: bool = sqlx::query_scalar(
            "SELECT COUNT(*) > 0 FROM pragma_table_info('settings') WHERE name='user_identifiers'",
        )
        .fetch_one(pool)
        .await?;

        if !user_identifiers_column_exists {
            tracing::info!("Adding 'user_identifiers' column to settings table");
            sqlx::query(
                r#"
                ALTER TABLE settings
                ADD COLUMN user_identifiers TEXT
                "#,
            )
            .execute(pool)
            .await?;
            tracing::info!("Successfully added 'user_identifiers' column");
        }

        // Migration: Add launch_on_login column to settings if it doesn't exist
        let launch_on_login_column_exists: bool = sqlx::query_scalar(
            "SELECT COUNT(*) > 0 FROM pragma_table_info('settings') WHERE name='launch_on_login'",
        )
        .fetch_one(pool)
        .await?;

        if !launch_on_login_column_exists {
            tracing::info!("Adding 'launch_on_login' column to settings table");
            sqlx::query(
                r#"
                ALTER TABLE settings
                ADD COLUMN launch_on_login BOOLEAN DEFAULT FALSE
                "#,
            )
            .execute(pool)
            .await?;
            tracing::info!("Successfully added 'launch_on_login' column");
        }

        // Migration: Remove category CHECK constraint to support custom categories
        // SQLite doesn't support dropping constraints, so we need to recreate the table
        // Check if constraint exists by examining the table schema
        let table_sql: String = sqlx::query_scalar(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='screenshots'",
        )
        .fetch_one(pool)
        .await
        .unwrap_or_default();

        tracing::info!("Current screenshots table schema check:");
        tracing::info!(
            "  Contains 'CHECK(category IN': {}",
            table_sql.contains("CHECK(category IN")
        );
        tracing::info!(
            "  Schema preview: {}",
            &table_sql.chars().take(200).collect::<String>()
        );

        let needs_migration = table_sql.contains("CHECK(category IN");

        if needs_migration {
            tracing::info!("Migrating screenshots table to remove category CHECK constraint...");

            // Begin transaction for atomic migration
            let mut tx = pool.begin().await?;

            // Create new table without CHECK constraint
            sqlx::query(
                r#"
                CREATE TABLE screenshots_new (
                    id TEXT PRIMARY KEY,
                    file_path TEXT NOT NULL UNIQUE,
                    filename TEXT NOT NULL,
                    file_size_bytes INTEGER,
                    file_format TEXT,
                    taken_at TEXT NOT NULL,
                    uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    processed_at TEXT,
                    extracted_text TEXT,
                    category TEXT,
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
                "#
            )
            .execute(&mut *tx)
            .await?;

            // Copy data from old table to new table
            sqlx::query(
                r#"
                INSERT INTO screenshots_new
                SELECT id, file_path, filename, file_size_bytes, file_format, taken_at,
                       uploaded_at, processed_at, extracted_text, category, ai_summary,
                       entities, sentiment, urgency_score, confidence_score, status,
                       error_message, retry_count, is_archived, is_favorited, user_notes,
                       device_type, screen_resolution, source, created_at, updated_at
                FROM screenshots
                "#,
            )
            .execute(&mut *tx)
            .await?;

            // Drop old table
            sqlx::query("DROP TABLE screenshots")
                .execute(&mut *tx)
                .await?;

            // Rename new table to original name
            sqlx::query("ALTER TABLE screenshots_new RENAME TO screenshots")
                .execute(&mut *tx)
                .await?;

            // Recreate indexes
            sqlx::query(
                "CREATE INDEX IF NOT EXISTS idx_screenshots_taken_at ON screenshots(taken_at DESC)",
            )
            .execute(&mut *tx)
            .await?;

            sqlx::query("CREATE INDEX IF NOT EXISTS idx_screenshots_status ON screenshots(status) WHERE status != 'processed'")
                .execute(&mut *tx)
                .await?;

            // Commit transaction
            tx.commit().await?;

            tracing::info!(
                "✓ Successfully migrated screenshots table to support custom categories"
            );

            // After migrating the table, we need to rebuild FTS if it exists
            let fts_exists: bool = sqlx::query_scalar(
                "SELECT COUNT(*) > 0 FROM sqlite_master WHERE type='table' AND name='screenshots_fts'"
            )
            .fetch_one(pool)
            .await
            .unwrap_or(false);

            if fts_exists {
                tracing::info!("Rebuilding FTS index after migration...");
                // Drop and recreate FTS triggers since table was recreated
                let _ = sqlx::query("DROP TRIGGER IF EXISTS screenshots_fts_insert")
                    .execute(pool)
                    .await;
                let _ = sqlx::query("DROP TRIGGER IF EXISTS screenshots_fts_update")
                    .execute(pool)
                    .await;
                let _ = sqlx::query("DROP TRIGGER IF EXISTS screenshots_fts_delete")
                    .execute(pool)
                    .await;

                // Delete all FTS data
                sqlx::query("DELETE FROM screenshots_fts")
                    .execute(pool)
                    .await?;

                tracing::info!("FTS index cleared, will be rebuilt below");
            }
        } else {
            tracing::info!(
                "Screenshots table already supports custom categories, skipping migration"
            );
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

        // FTS (Full-Text Search) Decision:
        // FTS has been intentionally disabled due to SQLite FTS5 corruption issues when using
        // the content= parameter to reference external tables. This corruption occurred during
        // table migrations and schema changes.
        //
        // Current Implementation: Text search uses LIKE queries on multiple columns
        // (extracted_text, filename, user_notes, category) which provides adequate performance
        // for typical use cases (< 10,000 screenshots).
        //
        // Future Consideration: If performance becomes an issue with large datasets, consider:
        // 1. Implementing standalone FTS5 table (not using content= parameter)
        // 2. Manual trigger-based synchronization between screenshots and FTS table
        // 3. Or continue using semantic search via embeddings for better quality results
        tracing::info!("Text search using LIKE queries (FTS5 disabled by design)");

        // Drop FTS table and triggers if they exist
        let _ = sqlx::query("DROP TRIGGER IF EXISTS screenshots_fts_insert")
            .execute(pool)
            .await;
        let _ = sqlx::query("DROP TRIGGER IF EXISTS screenshots_fts_update")
            .execute(pool)
            .await;
        let _ = sqlx::query("DROP TRIGGER IF EXISTS screenshots_fts_delete")
            .execute(pool)
            .await;
        let _ = sqlx::query("DROP TABLE IF EXISTS screenshots_fts")
            .execute(pool)
            .await;

        tracing::info!("Database migrations completed successfully");

        Ok(())
    }

    pub async fn get_settings(&self) -> Result<Settings> {
        let row = sqlx::query(
            r#"
            SELECT id, openai_api_key, openai_model, watched_folders, user_identifiers,
                   launch_on_login,
                   auto_process, notifications_enabled, onboarding_completed,
                   snipping_shortcut, snipping_folder, created_at, updated_at
            FROM settings WHERE id = 1
            "#,
        )
        .fetch_one(&self.pool)
        .await
        .context("Failed to fetch settings")?;

        let settings = Settings {
            id: row.get("id"),
            openai_api_key: row.get("openai_api_key"),
            openai_model: row.get("openai_model"),
            watched_folders: row.get("watched_folders"),
            user_identifiers: row.get("user_identifiers"),
            launch_on_login: row.get("launch_on_login"),
            auto_process: row.get("auto_process"),
            notifications_enabled: row.get("notifications_enabled"),
            onboarding_completed: row.get("onboarding_completed"),
            snipping_shortcut: row.get("snipping_shortcut"),
            snipping_folder: row.get("snipping_folder"),
            created_at: row.get("created_at"),
            updated_at: row.get("updated_at"),
        };

        Ok(settings)
    }

    pub async fn update_settings(
        &self,
        api_key: Option<String>,
        openai_model: Option<String>,
        watched_folders: Option<String>,
        user_identifiers: Option<String>,
    ) -> Result<()> {
        let mut query = String::from("UPDATE settings SET ");
        let mut updates = Vec::new();

        if api_key.is_some() {
            updates.push("openai_api_key = ?");
        }
        if openai_model.is_some() {
            updates.push("openai_model = ?");
        }
        if watched_folders.is_some() {
            updates.push("watched_folders = ?");
        }
        if user_identifiers.is_some() {
            updates.push("user_identifiers = ?");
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
        if let Some(model) = openai_model {
            sql_query = sql_query.bind(model);
        }
        if let Some(folders) = watched_folders {
            sql_query = sql_query.bind(folders);
        }
        if let Some(identifiers) = user_identifiers {
            sql_query = sql_query.bind(identifiers);
        }

        sql_query.execute(&self.pool).await?;

        Ok(())
    }

    pub async fn set_onboarding_completed(&self, completed: bool) -> Result<()> {
        sqlx::query(
            r#"
            UPDATE settings
            SET onboarding_completed = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = 1
            "#,
        )
        .bind(completed)
        .execute(&self.pool)
        .await
        .context("Failed to update onboarding status")?;

        tracing::info!("Set onboarding_completed to: {}", completed);

        Ok(())
    }

    pub async fn update_launch_on_login(&self, enabled: bool) -> Result<()> {
        sqlx::query(
            r#"
            UPDATE settings
            SET launch_on_login = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = 1
            "#,
        )
        .bind(enabled)
        .execute(&self.pool)
        .await
        .context("Failed to update launch-on-login setting")?;

        tracing::info!("Updated launch_on_login to: {}", enabled);

        Ok(())
    }

    pub async fn update_snipping_shortcut(&self, shortcut: &str) -> Result<()> {
        sqlx::query(
            r#"
            UPDATE settings
            SET snipping_shortcut = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = 1
            "#,
        )
        .bind(shortcut)
        .execute(&self.pool)
        .await
        .context("Failed to update snipping shortcut")?;

        tracing::info!("Updated snipping_shortcut to: {}", shortcut);

        Ok(())
    }

    pub async fn update_snipping_folder(&self, folder: Option<String>) -> Result<()> {
        let folder_clone = folder.clone();

        sqlx::query(
            r#"
            UPDATE settings
            SET snipping_folder = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = 1
            "#,
        )
        .bind(folder)
        .execute(&self.pool)
        .await
        .context("Failed to update snipping folder")?;

        tracing::info!("Updated snipping_folder to: {:?}", folder_clone);

        Ok(())
    }

    /// Insert a screenshot, returning (id, was_newly_inserted)
    pub async fn insert_screenshot(
        &self,
        file_path: &str,
        filename: &str,
        file_size: Option<i64>,
        source: &str,
    ) -> Result<(String, bool)> {
        // First check if screenshot already exists
        let existing: Option<String> =
            sqlx::query_scalar("SELECT id FROM screenshots WHERE file_path = ?")
                .bind(file_path)
                .fetch_optional(&self.pool)
                .await?;

        if let Some(existing_id) = existing {
            // Update the source if it's being detected by watcher or if new source is "manual" (snipping tool)
            // "manual" takes precedence over "watcher" or "initial_scan"
            if source == "watcher" || source == "manual" {
                sqlx::query(
                    r#"
                    UPDATE screenshots
                    SET source = ?,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                    "#,
                )
                .bind(source)
                .bind(&existing_id)
                .execute(&self.pool)
                .await?;

                tracing::info!(
                    "Updated screenshot source: {} ({}) [source: {}]",
                    filename,
                    existing_id,
                    source
                );
            }
            return Ok((existing_id, false)); // Return existing ID and false (not newly inserted)
        }

        // Insert new screenshot
        let id = uuid::Uuid::new_v4().to_string();
        let taken_at = chrono::Utc::now().to_rfc3339();

        // Determine device type based on platform
        #[cfg(target_os = "windows")]
        let device_type = "windows";
        #[cfg(target_os = "macos")]
        let device_type = "macos";
        #[cfg(target_os = "linux")]
        let device_type = "linux";
        #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
        let device_type = "unknown";

        // Try to insert - if it fails due to UNIQUE constraint (race condition), fetch the existing record
        match sqlx::query(
            r#"
            INSERT INTO screenshots (id, file_path, filename, file_size_bytes, taken_at, status, device_type, source)
            VALUES (?, ?, ?, ?, ?, 'pending_ai', ?, ?)
            "#
        )
        .bind(&id)
        .bind(file_path)
        .bind(filename)
        .bind(file_size)
        .bind(&taken_at)
        .bind(device_type)
        .bind(source)
        .execute(&self.pool)
        .await
        {
            Ok(_) => {
                tracing::info!("Inserted screenshot: {} ({}) [source: {}]", filename, id, source);
                Ok((id, true)) // Return new ID and true (newly inserted)
            }
            Err(e) => {
                // Check if this is a UNIQUE constraint violation (race condition)
                if e.to_string().contains("UNIQUE constraint failed") {
                    tracing::warn!("Race condition detected inserting screenshot, fetching existing record: {}", filename);
                    // Another thread inserted it between our check and insert, fetch it now
                    let existing_id: String = sqlx::query_scalar(
                        "SELECT id FROM screenshots WHERE file_path = ?"
                    )
                    .bind(file_path)
                    .fetch_one(&self.pool)
                    .await
                    .context("Failed to fetch screenshot after UNIQUE constraint violation")?;

                    tracing::info!("Found existing screenshot after race: {} ({}) [source: {}]", filename, existing_id, source);
                    Ok((existing_id, false)) // Return existing ID and false (not newly inserted)
                } else {
                    // Some other database error occurred
                    Err(e).context("Failed to insert screenshot")
                }
            }
        }
    }

    pub async fn get_screenshots(&self, limit: i64, offset: i64) -> Result<Vec<Screenshot>> {
        let rows = sqlx::query(
            r#"
            SELECT id, file_path, filename, file_size_bytes, taken_at, status,
                   extracted_text, category, source, user_notes, title, created_at
            FROM screenshots
            WHERE NOT is_archived
            ORDER BY taken_at DESC
            LIMIT ? OFFSET ?
            "#,
        )
        .bind(limit)
        .bind(offset)
        .fetch_all(&self.pool)
        .await
        .context("Failed to fetch screenshots")?;

        let screenshots: Vec<Screenshot> = rows
            .iter()
            .map(|row| Screenshot {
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
                title: row.get("title"),
                created_at: row.get("created_at"),
            })
            .collect();

        Ok(screenshots)
    }

    pub async fn update_screenshot_ai_results(
        &self,
        screenshot_id: &str,
        extracted_text: &str,
        category: &str,
        title: Option<&str>,
    ) -> Result<()> {
        match sqlx::query(
            r#"
            UPDATE screenshots
            SET extracted_text = ?,
                category = ?,
                title = ?,
                status = 'processed',
                processed_at = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            "#,
        )
        .bind(extracted_text)
        .bind(category)
        .bind(title)
        .bind(screenshot_id)
        .execute(&self.pool)
        .await
        {
            Ok(_) => Ok(()),
            Err(e) => {
                tracing::error!(
                    "Failed to update screenshot AI results for {}: category='{}', error: {:?}",
                    screenshot_id,
                    category,
                    e
                );
                Err(anyhow::anyhow!(
                    "Failed to update screenshot AI results: {}",
                    e
                ))
            }
        }
    }

    pub async fn get_pending_screenshots(&self, limit: i64) -> Result<Vec<Screenshot>> {
        let rows = sqlx::query(
            r#"
            SELECT id, file_path, filename, file_size_bytes, taken_at, status,
                   extracted_text, category, source, user_notes, title, created_at
            FROM screenshots
            WHERE status = 'pending_ai' AND source = 'watcher'
            ORDER BY taken_at DESC
            LIMIT ?
            "#,
        )
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .context("Failed to fetch pending screenshots")?;

        let screenshots: Vec<Screenshot> = rows
            .iter()
            .map(|row| Screenshot {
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
                title: row.get("title"),
                created_at: row.get("created_at"),
            })
            .collect();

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
        self.insert_task_with_reminder(
            screenshot_id,
            title,
            description,
            category,
            ai_confidence,
            None,
        )
        .await
    }

    pub async fn insert_task_with_reminder(
        &self,
        screenshot_id: Option<&str>,
        title: &str,
        description: Option<&str>,
        category: Option<&str>,
        ai_confidence: Option<f64>,
        reminder_at: Option<&str>,
    ) -> Result<String> {
        // Default priority to 1 (low) for backward compatibility
        self.insert_task_with_reminder_and_priority(
            screenshot_id,
            title,
            description,
            category,
            ai_confidence,
            reminder_at,
            1,
        )
        .await
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn insert_task_with_reminder_and_priority(
        &self,
        screenshot_id: Option<&str>,
        title: &str,
        description: Option<&str>,
        category: Option<&str>,
        ai_confidence: Option<f64>,
        reminder_at: Option<&str>,
        priority: i64,
    ) -> Result<String> {
        let id = uuid::Uuid::new_v4().to_string();

        sqlx::query!(
            r#"
            INSERT INTO tasks (id, screenshot_id, title, description, category, ai_confidence, ai_extracted, reminder_at, priority)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            "#,
            id,
            screenshot_id,
            title,
            description,
            category,
            ai_confidence,
            true,
            reminder_at,
            priority
        )
        .execute(&self.pool)
        .await
        .context("Failed to insert task")?;

        tracing::info!(
            "Inserted task: {} ({}) with reminder: {:?}, priority: {}",
            title,
            id,
            reminder_at,
            priority
        );

        Ok(id)
    }

    pub async fn get_tasks(
        &self,
        status: Option<&str>,
        limit: i64,
        offset: i64,
    ) -> Result<Vec<Task>> {
        let tasks = if let Some(status_filter) = status {
            sqlx::query_as!(
                Task,
                r#"
                SELECT id as "id!", screenshot_id, title as "title!", description, category, due_date,
                       reminder_at, reminder_sent as "reminder_sent: bool", status as "status!",
                       completed_at, priority as "priority!", ai_confidence,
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
                       reminder_at, reminder_sent as "reminder_sent: bool", status as "status!",
                       completed_at, priority as "priority!", ai_confidence,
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
            "#,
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
            SELECT id, name, prompt, creates_tasks, color, created_at, updated_at
            FROM custom_categories
            ORDER BY name ASC
            "#,
        )
        .fetch_all(&self.pool)
        .await
        .context("Failed to fetch custom categories")?;

        let categories: Vec<CustomCategory> = rows
            .iter()
            .map(|row| CustomCategory {
                id: row.get("id"),
                name: row.get("name"),
                prompt: row.get("prompt"),
                creates_tasks: row.get("creates_tasks"),
                color: row.get("color"),
                created_at: row.get("created_at"),
                updated_at: row.get("updated_at"),
            })
            .collect();

        Ok(categories)
    }

    pub async fn add_custom_category(
        &self,
        name: &str,
        prompt: &str,
        creates_tasks: bool,
        color: &str,
    ) -> Result<i64> {
        let result = sqlx::query(
            r#"
            INSERT INTO custom_categories (name, prompt, creates_tasks, color)
            VALUES (?, ?, ?, ?)
            "#,
        )
        .bind(name)
        .bind(prompt)
        .bind(creates_tasks)
        .bind(color)
        .execute(&self.pool)
        .await
        .context("Failed to insert custom category")?;

        tracing::info!("Added custom category: {} with color {}", name, color);

        Ok(result.last_insert_rowid())
    }

    pub async fn update_custom_category(
        &self,
        id: i64,
        name: &str,
        prompt: &str,
        creates_tasks: bool,
        color: &str,
    ) -> Result<()> {
        sqlx::query(
            r#"
            UPDATE custom_categories
            SET name = ?,
                prompt = ?,
                creates_tasks = ?,
                color = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            "#,
        )
        .bind(name)
        .bind(prompt)
        .bind(creates_tasks)
        .bind(color)
        .bind(id)
        .execute(&self.pool)
        .await
        .context("Failed to update custom category")?;

        tracing::info!(
            "Updated custom category: {} (id: {}) with color {}",
            name,
            id,
            color
        );

        Ok(())
    }

    pub async fn delete_custom_category(&self, id: i64) -> Result<()> {
        sqlx::query(
            r#"
            DELETE FROM custom_categories
            WHERE id = ?
            "#,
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
            "#,
        )
        .fetch_all(&self.pool)
        .await
        .context("Failed to fetch task creating categories")?;

        Ok(categories)
    }

    /// Get the status of a screenshot by ID
    pub async fn get_screenshot_status(&self, screenshot_id: &str) -> Result<Option<String>> {
        let status: Option<String> =
            sqlx::query_scalar("SELECT status FROM screenshots WHERE id = ?")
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
        self.create_task_with_reminder(
            screenshot_id,
            title,
            description,
            category,
            due_date,
            priority,
            None,
        )
        .await
    }

    /// Create a new task with reminder (manually, not AI-extracted)
    #[allow(clippy::too_many_arguments)]
    pub async fn create_task_with_reminder(
        &self,
        screenshot_id: Option<&str>,
        title: &str,
        description: Option<&str>,
        category: Option<&str>,
        due_date: Option<&str>,
        priority: i64,
        reminder_at: Option<&str>,
    ) -> Result<String> {
        let id = uuid::Uuid::new_v4().to_string();

        sqlx::query!(
            r#"
            INSERT INTO tasks (id, screenshot_id, title, description, category, due_date, priority, ai_extracted, reminder_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            "#,
            id,
            screenshot_id,
            title,
            description,
            category,
            due_date,
            priority,
            false,
            reminder_at
        )
        .execute(&self.pool)
        .await
        .context("Failed to create task")?;

        tracing::info!(
            "Created task: {} ({}) with reminder: {:?}",
            title,
            id,
            reminder_at
        );

        Ok(id)
    }

    /// Update an existing task
    #[allow(clippy::too_many_arguments)]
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
        self.update_task_with_reminder(
            task_id,
            title,
            description,
            category,
            due_date.map(Some),
            priority,
            status,
            None,
        )
        .await
    }

    /// Update an existing task with reminder
    #[allow(clippy::too_many_arguments)]
    pub async fn update_task_with_reminder(
        &self,
        task_id: &str,
        title: Option<&str>,
        description: Option<&str>,
        category: Option<&str>,
        due_date: Option<Option<&str>>,
        priority: Option<i64>,
        status: Option<&str>,
        reminder_at: Option<Option<&str>>,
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
        if reminder_at.is_some() {
            updates.push("reminder_at = ?");
            updates.push("reminder_sent = FALSE");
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
        if let Some(r) = reminder_at {
            sql_query = sql_query.bind(r);
        }
        sql_query = sql_query.bind(task_id);

        sql_query.execute(&self.pool).await?;

        tracing::info!(
            "Updated task: {} with due_date: {:?}, reminder: {:?}",
            task_id,
            due_date,
            reminder_at
        );

        Ok(())
    }

    /// Get tasks with reminders that are due and haven't been sent yet
    pub async fn get_tasks_with_due_reminders(&self) -> Result<Vec<Task>> {
        let now = chrono::Utc::now().to_rfc3339();

        let tasks = sqlx::query_as!(
            Task,
            r#"
            SELECT id as "id!", screenshot_id, title as "title!", description, category, due_date,
                   reminder_at, reminder_sent as "reminder_sent: bool", status as "status!",
                   completed_at, priority as "priority!", ai_confidence,
                   ai_extracted as "ai_extracted: bool", created_at as "created_at!"
            FROM tasks
            WHERE reminder_at IS NOT NULL
              AND reminder_at <= ?
              AND reminder_sent = FALSE
              AND status = 'pending'
            ORDER BY reminder_at ASC
            "#,
            now
        )
        .fetch_all(&self.pool)
        .await
        .context("Failed to fetch tasks with due reminders")?;

        Ok(tasks)
    }

    /// Mark a reminder as sent
    pub async fn mark_reminder_sent(&self, task_id: &str) -> Result<()> {
        sqlx::query!(
            r#"
            UPDATE tasks
            SET reminder_sent = TRUE,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            "#,
            task_id
        )
        .execute(&self.pool)
        .await
        .context("Failed to mark reminder as sent")?;

        tracing::info!("Marked reminder as sent for task: {}", task_id);

        Ok(())
    }

    /// Update screenshot notes
    pub async fn update_screenshot_notes(&self, screenshot_id: &str, notes: &str) -> Result<()> {
        sqlx::query(
            r#"
            UPDATE screenshots
            SET user_notes = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            "#,
        )
        .bind(notes)
        .bind(screenshot_id)
        .execute(&self.pool)
        .await
        .context("Failed to update screenshot notes")?;

        tracing::info!("Updated notes for screenshot: {}", screenshot_id);

        Ok(())
    }

    /// Update screenshot category
    pub async fn update_screenshot_category(
        &self,
        screenshot_id: &str,
        category: &str,
    ) -> Result<()> {
        sqlx::query(
            r#"
            UPDATE screenshots
            SET category = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            "#,
        )
        .bind(category)
        .bind(screenshot_id)
        .execute(&self.pool)
        .await
        .context("Failed to update screenshot category")?;

        tracing::info!(
            "Updated category for screenshot {} to: {}",
            screenshot_id,
            category
        );

        Ok(())
    }

    /// Update screenshot title
    pub async fn update_screenshot_title(&self, screenshot_id: &str, title: &str) -> Result<()> {
        sqlx::query(
            r#"
            UPDATE screenshots
            SET title = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            "#,
        )
        .bind(title)
        .bind(screenshot_id)
        .execute(&self.pool)
        .await
        .context("Failed to update screenshot title")?;

        tracing::info!(
            "Updated title for screenshot {} to: {}",
            screenshot_id,
            title
        );

        Ok(())
    }

    /// Get screenshot by ID
    pub async fn get_screenshot_by_id(&self, screenshot_id: &str) -> Result<Option<Screenshot>> {
        let row = sqlx::query(
            r#"
            SELECT id, file_path, filename, file_size_bytes, taken_at, status,
                   extracted_text, category, source, user_notes, title, created_at
            FROM screenshots
            WHERE id = ?
            "#,
        )
        .bind(screenshot_id)
        .fetch_optional(&self.pool)
        .await
        .context("Failed to fetch screenshot")?;

        if let Some(row) = row {
            Ok(Some(Screenshot {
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
                title: row.get("title"),
                created_at: row.get("created_at"),
            }))
        } else {
            Ok(None)
        }
    }

    /// Get comprehensive text for a screenshot (for embedding generation)
    /// Includes: extracted_text + user_notes + task titles and descriptions
    pub async fn get_screenshot_searchable_text(&self, screenshot_id: &str) -> Result<String> {
        // Get screenshot text and notes
        let screenshot_data: Option<(Option<String>, Option<String>, Option<String>)> =
            sqlx::query_as(
                "SELECT extracted_text, user_notes, ai_summary FROM screenshots WHERE id = ?",
            )
            .bind(screenshot_id)
            .fetch_optional(&self.pool)
            .await?;

        let (extracted_text, user_notes, ai_summary) = match screenshot_data {
            Some(data) => data,
            None => return Err(anyhow::anyhow!("Screenshot not found")),
        };

        let mut searchable_text = String::new();

        // Add extracted text
        if let Some(text) = extracted_text {
            searchable_text.push_str(&text);
        }

        // Add summary
        if let Some(summary) = ai_summary {
            searchable_text.push('\n');
            searchable_text.push_str(&summary);
        }

        // Add user notes
        if let Some(notes) = user_notes {
            if !notes.is_empty() {
                searchable_text.push('\n');
                searchable_text.push_str(&notes);
            }
        }

        // Get all tasks for this screenshot
        let task_texts: Vec<(String, Option<String>)> =
            sqlx::query_as("SELECT title, description FROM tasks WHERE screenshot_id = ?")
                .bind(screenshot_id)
                .fetch_all(&self.pool)
                .await?;

        // Add task titles and descriptions
        for (title, description) in task_texts {
            searchable_text.push('\n');
            searchable_text.push_str(&title);
            if let Some(desc) = description {
                searchable_text.push(' ');
                searchable_text.push_str(&desc);
            }
        }

        Ok(searchable_text)
    }

    /// Get screenshot notes
    pub async fn get_screenshot_notes(&self, screenshot_id: &str) -> Result<Option<String>> {
        let notes: Option<String> =
            sqlx::query_scalar("SELECT user_notes FROM screenshots WHERE id = ?")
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
        let embedding_json =
            serde_json::to_string(embedding).context("Failed to serialize embedding")?;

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
            "#,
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
            "SELECT embedding_data FROM screenshot_embeddings WHERE screenshot_id = ?",
        )
        .bind(screenshot_id)
        .fetch_optional(&self.pool)
        .await?;

        if let Some(json) = embedding_json {
            let embedding: Vec<f32> =
                serde_json::from_str(&json).context("Failed to deserialize embedding")?;
            Ok(Some(embedding))
        } else {
            Ok(None)
        }
    }

    /// Search screenshots using LIKE queries (FTS disabled temporarily)
    pub async fn search_by_text(&self, query: &str, limit: i64) -> Result<Vec<Screenshot>> {
        if query.trim().is_empty() {
            return Ok(Vec::new());
        }

        let query_pattern = format!("%{}%", query);

        // Search in screenshots table
        let screenshot_rows = sqlx::query(
            r#"
            SELECT id, file_path, filename, file_size_bytes, taken_at, status,
                   extracted_text, category, source, user_notes, title, created_at
            FROM screenshots
            WHERE NOT is_archived
              AND (
                extracted_text LIKE ? OR
                filename LIKE ? OR
                user_notes LIKE ? OR
                category LIKE ?
              )
            ORDER BY taken_at DESC
            LIMIT ?
            "#,
        )
        .bind(&query_pattern)
        .bind(&query_pattern)
        .bind(&query_pattern)
        .bind(&query_pattern)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .unwrap_or_default();

        let mut screenshots: Vec<Screenshot> = screenshot_rows
            .iter()
            .map(|row| Screenshot {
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
                title: row.get("title"),
                created_at: row.get("created_at"),
            })
            .collect();

        // Also search in tasks and include their screenshots
        if screenshots.len() < limit as usize {
            let task_screenshot_ids: Vec<String> = sqlx::query_scalar(
                "SELECT DISTINCT screenshot_id FROM tasks WHERE (title LIKE ? OR description LIKE ?) AND screenshot_id IS NOT NULL"
            )
            .bind(&query_pattern)
            .bind(&query_pattern)
            .fetch_all(&self.pool)
            .await
            .unwrap_or_default();

            if !task_screenshot_ids.is_empty() {
                let existing_ids: std::collections::HashSet<String> =
                    screenshots.iter().map(|s| s.id.clone()).collect();

                let placeholders = task_screenshot_ids
                    .iter()
                    .map(|_| "?")
                    .collect::<Vec<_>>()
                    .join(",");
                let query_str = format!(
                    r#"
                    SELECT id, file_path, filename, file_size_bytes, taken_at, status,
                           extracted_text, category, source, user_notes, title, created_at
                    FROM screenshots
                    WHERE id IN ({}) AND NOT is_archived
                    ORDER BY taken_at DESC
                    "#,
                    placeholders
                );

                let mut query = sqlx::query(&query_str);
                for id in &task_screenshot_ids {
                    query = query.bind(id);
                }

                let rows = query.fetch_all(&self.pool).await.unwrap_or_default();

                for row in rows {
                    let id: String = row.get("id");
                    if !existing_ids.contains(&id) {
                        screenshots.push(Screenshot {
                            id,
                            file_path: row.get("file_path"),
                            filename: row.get("filename"),
                            file_size_bytes: row.get("file_size_bytes"),
                            taken_at: row.get("taken_at"),
                            status: row.get("status"),
                            extracted_text: row.get("extracted_text"),
                            category: row.get("category"),
                            source: row.get("source"),
                            user_notes: row.get("user_notes"),
                            title: row.get("title"),
                            created_at: row.get("created_at"),
                        });
                    }
                }
            }
        }

        // Limit results
        screenshots.truncate(limit as usize);

        Ok(screenshots)
    }

    /// Search screenshots by similarity to query embedding
    pub async fn search_by_embedding(
        &self,
        query_embedding: &[f32],
        limit: i64,
    ) -> Result<Vec<Screenshot>> {
        // Get all screenshots with embeddings (less restrictive filtering)
        let rows = sqlx::query(
            r#"
            SELECT s.id, s.file_path, s.filename, s.file_size_bytes, s.taken_at, s.status,
                   s.extracted_text, s.category, s.source, s.user_notes, s.title, s.created_at,
                   e.embedding_data
            FROM screenshots s
            INNER JOIN screenshot_embeddings e ON s.id = e.screenshot_id
            WHERE NOT s.is_archived
            "#,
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
                title: row.get("title"),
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
