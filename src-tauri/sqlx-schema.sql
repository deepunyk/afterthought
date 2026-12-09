-- Schema used only at compile time: sqlx's query! macros check the tasks queries
-- against it. The app creates its real database at runtime in src/db.rs.
-- Only the key is needed here, for the foreign key on tasks.screenshot_id.
CREATE TABLE IF NOT EXISTS screenshots (
    id TEXT PRIMARY KEY
);

-- reminder_sent is NOT NULL here so the macros map it to bool. The app always
-- relies on its FALSE default and never writes NULL.
CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    screenshot_id TEXT REFERENCES screenshots(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT,
    category TEXT,
    due_date TEXT,
    reminder_at TEXT,
    reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'done', 'archived')),
    completed_at TEXT,
    priority INTEGER DEFAULT 0 CHECK(priority BETWEEN 0 AND 3),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
