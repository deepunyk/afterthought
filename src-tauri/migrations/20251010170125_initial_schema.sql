-- Enable WAL mode and foreign keys
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

-- Create settings table
CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    openai_api_key TEXT,
    openai_model TEXT NOT NULL DEFAULT 'gpt-5.4-nano',
    watched_folders TEXT NOT NULL DEFAULT '[]',
    auto_process BOOLEAN NOT NULL DEFAULT TRUE,
    batch_size INTEGER NOT NULL DEFAULT 5,
    notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    notification_sound BOOLEAN NOT NULL DEFAULT TRUE,
    default_category TEXT NOT NULL DEFAULT 'other',
    theme TEXT NOT NULL DEFAULT 'light',
    timeline_view TEXT NOT NULL DEFAULT 'grid',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Initialize settings
INSERT OR IGNORE INTO settings (id) VALUES (1);

-- Create screenshots table
CREATE TABLE IF NOT EXISTS screenshots (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    file_path TEXT NOT NULL UNIQUE,
    filename TEXT NOT NULL,
    file_size_bytes INTEGER,
    file_format TEXT,
    taken_at TEXT NOT NULL,
    uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_at TEXT,
    extracted_text TEXT,
    category TEXT CHECK(category IN ('work', 'personal', 'reference', 'idea', 'other')),
    ai_summary TEXT,
    entities TEXT,
    sentiment TEXT CHECK(sentiment IN ('positive', 'neutral', 'negative')),
    urgency_score INTEGER CHECK(urgency_score BETWEEN 1 AND 5),
    confidence_score REAL,
    status TEXT NOT NULL DEFAULT 'pending_ai' CHECK(status IN ('pending_ai', 'processing', 'processed', 'error')),
    error_message TEXT,
    retry_count INTEGER NOT NULL DEFAULT 0,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    is_favorited BOOLEAN NOT NULL DEFAULT FALSE,
    user_notes TEXT,
    device_type TEXT,
    screen_resolution TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_screenshots_taken_at ON screenshots(taken_at DESC);
CREATE INDEX IF NOT EXISTS idx_screenshots_status ON screenshots(status) WHERE status != 'processed';

-- Create tasks table
CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    screenshot_id TEXT REFERENCES screenshots(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT,
    category TEXT,
    due_date TEXT,
    reminder_at TEXT,
    reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'done', 'archived')),
    completed_at TEXT,
    priority INTEGER NOT NULL DEFAULT 0 CHECK(priority BETWEEN 0 AND 3),
    ai_confidence REAL,
    ai_extracted BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Create task indexes
CREATE INDEX IF NOT EXISTS idx_tasks_screenshot ON tasks(screenshot_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status_due ON tasks(status, due_date) WHERE status = 'pending';
