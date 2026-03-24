-- Initialize database with source column
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

-- Create settings table
CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    openai_api_key TEXT,
    openai_model TEXT DEFAULT 'gpt-5.4-nano',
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
);

-- Initialize settings
INSERT OR IGNORE INTO settings (id) VALUES (1);

-- Create screenshots table with source column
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
    category TEXT CHECK(category IN ('bug', 'feature', 'support', 'docs', 'other')),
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
    reminder_sent BOOLEAN DEFAULT FALSE,
    status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'done', 'archived')),
    completed_at TEXT,
    priority INTEGER DEFAULT 0 CHECK(priority BETWEEN 0 AND 3),
    ai_confidence REAL,
    ai_extracted BOOLEAN DEFAULT FALSE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Create task indexes
CREATE INDEX IF NOT EXISTS idx_tasks_screenshot ON tasks(screenshot_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status_due ON tasks(status, due_date) WHERE status = 'pending';

-- Create custom_categories table
CREATE TABLE IF NOT EXISTS custom_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    prompt TEXT NOT NULL,
    creates_tasks BOOLEAN DEFAULT FALSE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Insert default categories
INSERT OR IGNORE INTO custom_categories (name, prompt, creates_tasks) VALUES
    ('bug', 'Bug reports, error messages, stack traces, failed tests, issues, defects, crashes, debugging sessions', 1),
    ('feature', 'Feature requests, product ideas, user stories, specifications, roadmap items, enhancement proposals', 1),
    ('support', 'Customer support tickets, user questions, incident reports, troubleshooting, escalations, user feedback', 1),
    ('docs', 'Documentation, technical specs, API references, architecture diagrams, runbooks, guides, tutorials', 0),
    ('other', 'General content that doesn''t fit other categories', 0);
