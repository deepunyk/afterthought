-- Add source column to track where screenshots came from
ALTER TABLE screenshots ADD COLUMN source TEXT NOT NULL DEFAULT 'unknown';

-- Create index for source column for faster queries
CREATE INDEX IF NOT EXISTS idx_screenshots_source ON screenshots(source);
