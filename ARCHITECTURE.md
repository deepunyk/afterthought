# Architecture

This document describes the technical architecture of Afterthought, a local-first desktop application for screenshot management and AI-powered task extraction.

## Table of Contents

- [Design Principles](#design-principles)
- [System Architecture](#system-architecture)
- [Data Flow](#data-flow)
- [Component Details](#component-details)
- [Database Design](#database-design)
- [API Design](#api-design)
- [Security](#security)

## Design Principles

### Local-First Architecture

Afterthought follows local-first principles:

1. **Data Locality**: All user data (screenshots, database) stored locally
2. **Offline-Capable**: Core functionality works without internet
3. **Privacy by Default**: No data sent to external servers except OpenAI API
4. **User Ownership**: Users control their data completely
5. **Fast**: No network latency except AI processing

### Key Architectural Decisions

| Decision | Rationale |
|----------|-----------|
| **Tauri over Electron** | Smaller bundle size (600KB vs 100MB+), better performance, Rust security |
| **SQLite over PostgreSQL** | Zero configuration, single-file database, perfect for local-first |
| **React over Native UI** | Cross-platform consistency, faster development, rich ecosystem |
| **Rust backend** | Memory safety, performance, excellent async support |
| **User's OpenAI key** | Privacy (no proxy server), cost control, transparency |

## System Architecture

### High-Level Overview

```
┌─────────────────────────────────────────────────────────────┐
│              USER'S MACHINE (macOS/Windows)                  │
│                                                              │
│  ┌────────────────────────────────────────────────────┐    │
│  │          Afterthought Desktop App (Tauri)          │    │
│  │                                                      │    │
│  │  ┌─────────────┐  ┌──────────────┐  ┌───────────┐ │    │
│  │  │ File Watcher│  │  UI Layer    │  │ Settings  │ │    │
│  │  │ (FSEvents/  │  │  (React)     │  │ (API Key) │ │    │
│  │  │  FileWatch) │  └──────┬───────┘  └─────┬─────┘ │    │
│  │  └──────┬──────┘         │                │       │    │
│  │         │                │                │       │    │
│  │  ┌──────▼────────────────▼────────────────▼─────┐ │    │
│  │  │         Application Core (Rust/TS)           │ │    │
│  │  │  - Screenshot detection                       │ │    │
│  │  │  - Task extraction logic                      │ │    │
│  │  │  - Search engine                              │ │    │
│  │  │  - Notification scheduler                     │ │    │
│  │  └────────┬─────────────┬────────────┬──────────┘ │    │
│  │           │             │            │            │    │
│  │  ┌────────▼──────┐  ┌───▼─────┐  ┌──▼─────────┐  │    │
│  │  │ SQLite DB     │  │ File    │  │ AI Queue   │  │    │
│  │  │ + FTS5        │  │ System  │  │ (pending)  │  │    │
│  │  │ + sqlite-vss  │  │ Storage │  └──┬─────────┘  │    │
│  │  └───────────────┘  └─────────┘     │            │    │
│  └────────────────────────────────────┼─────────────┘    │
│                                        │                   │
└────────────────────────────────────────┼───────────────────┘
                                         │
                                         │ HTTPS
                                         │
                                   ┌─────▼─────┐
                                   │  OpenAI   │
                                   │    API    │
                                   │ (User's   │
                                   │   Key)    │
                                   └───────────┘
```

### Component Layers

#### 1. Presentation Layer (Frontend)
- **Technology**: React + TypeScript
- **Responsibilities**:
  - Render UI components (timeline, task list, search)
  - Handle user interactions
  - Invoke Tauri commands
  - Display loading/error states

#### 2. Application Layer (Backend)
- **Technology**: Rust (Tauri)
- **Responsibilities**:
  - File system operations (watch, read, write)
  - Database operations (CRUD)
  - AI API integration
  - Background task processing
  - Notification scheduling

#### 3. Data Layer
- **Technology**: SQLite with extensions
- **Responsibilities**:
  - Persist screenshots metadata
  - Store tasks and tags
  - Full-text search (FTS5)
  - Vector search (sqlite-vss)

## Data Flow

### Screenshot → Task Pipeline

```
┌─────────────────────────────────────────────────────────────┐
│ 1. CAPTURE                                                   │
│    User takes screenshot → Saved to ~/Screenshots            │
└─────────────────────────────────┬───────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────┐
│ 2. DETECTION                                                 │
│    File watcher detects new .png/.jpg file                  │
│    - Read file metadata (timestamp, size, path)             │
│    - Insert into SQLite: screenshots table                  │
│    - Status: 'pending_ai'                                   │
└─────────────────────────────────┬───────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────┐
│ 3. AI PROCESSING (Background Worker)                        │
│    - Read screenshot from filesystem                         │
│    - Convert to base64                                       │
│    - Call OpenAI GPT-4o Vision API                          │
│      {                                                       │
│        model: "gpt-4o",                                     │
│        messages: [{                                         │
│          role: "user",                                      │
│          content: [image, prompt]                           │
│        }]                                                    │
│      }                                                       │
│    - Parse AI response (JSON)                               │
│    - Generate text embedding                                │
│    - Update SQLite: extracted_text, category, etc.          │
│    - Status: 'processed'                                    │
└─────────────────────────────────┬───────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────┐
│ 4. TASK EXTRACTION                                           │
│    If AI found actionable items:                            │
│    - Create task records in tasks table                     │
│    - Link to screenshot (foreign key)                       │
│    - Parse deadline (natural language → date)               │
│    - Schedule OS notification if reminder set               │
└─────────────────────────────────┬───────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────┐
│ 5. INDEXING                                                  │
│    - Update FTS5 index (full-text search)                   │
│    - Insert embedding into sqlite-vss (semantic search)     │
│    - Emit event to frontend (new data available)            │
└─────────────────────────────────┬───────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────┐
│ 6. USER INTERACTION                                          │
│    - View in timeline                                        │
│    - Search by text or semantics                            │
│    - Mark tasks as done                                      │
│    - Edit/delete/archive                                     │
└─────────────────────────────────────────────────────────────┘
```

### AI Processing Details

**OpenAI API Call Flow:**

```rust
// Pseudo-code
async fn process_screenshot(screenshot_id: String) -> Result<()> {
    // 1. Read screenshot
    let screenshot = db.get_screenshot(screenshot_id)?;
    let image_bytes = fs::read(&screenshot.file_path)?;
    let base64_image = base64::encode(&image_bytes);

    // 2. Call OpenAI Vision API
    let response = openai_client
        .chat_completion()
        .model("gpt-4o")
        .messages([
            Message::new()
                .role("user")
                .content([
                    Content::Image(base64_image),
                    Content::Text(AI_PROMPT),
                ])
        ])
        .send()
        .await?;

    // 3. Parse AI response
    let ai_result: AIAnalysisResult = serde_json::from_str(
        &response.choices[0].message.content
    )?;

    // 4. Generate embedding for semantic search
    let embedding = openai_client
        .create_embedding()
        .model("text-embedding-3-small")
        .input(&ai_result.extracted_text)
        .send()
        .await?;

    // 5. Update database
    db.update_screenshot(screenshot_id, ai_result)?;
    db.insert_embedding(screenshot_id, embedding)?;

    // 6. Create tasks if found
    for task in ai_result.tasks {
        db.create_task(screenshot_id, task)?;
    }

    Ok(())
}
```

**AI Prompt Template:**

```
Analyze this screenshot and extract:

1. All text content (OCR) - Extract every visible text
2. Category - Choose one: work, personal, reference, idea, other
3. Actionable tasks - Any TODO items or actions mentioned
4. Suggested deadline - Parse any dates or deadlines mentioned
5. Key entities - People names, dates, amounts, companies
6. Sentiment - positive, neutral, negative
7. Urgency score - 1-5 (1=low, 5=urgent)

Return as JSON:
{
  "extracted_text": "Full text content here...",
  "category": "work",
  "tasks": [
    {
      "title": "Review proposal",
      "due_date": "2024-03-15",
      "priority": 2
    }
  ],
  "entities": [
    {"type": "person", "value": "John Smith"},
    {"type": "date", "value": "2024-03-15"},
    {"type": "amount", "value": "$1,500"}
  ],
  "sentiment": "neutral",
  "urgency_score": 3,
  "summary": "Brief 1-sentence summary"
}
```

## Component Details

### File Watcher (Rust)

**Location**: `src-tauri/src/watcher.rs`

**Responsibilities**:
- Watch configured folders for new screenshot files
- Detect file creation events
- Filter by image extensions (.png, .jpg, .jpeg, .heic)
- Trigger screenshot processing

**Implementation**:
```rust
use notify::{Watcher, RecursiveMode, Result};
use std::sync::mpsc::channel;

pub struct ScreenshotWatcher {
    watcher: RecommendedWatcher,
    db: Database,
}

impl ScreenshotWatcher {
    pub fn new(db: Database) -> Result<Self> {
        let (tx, rx) = channel();
        let mut watcher = notify::watcher(tx, Duration::from_secs(2))?;

        // Watch default screenshot folder
        let screenshots_dir = get_screenshots_dir()?;
        watcher.watch(&screenshots_dir, RecursiveMode::NonRecursive)?;

        // Handle events
        tokio::spawn(async move {
            while let Ok(event) = rx.recv() {
                if let DebouncedEvent::Create(path) = event {
                    if is_screenshot(&path) {
                        Self::handle_new_screenshot(&db, &path).await;
                    }
                }
            }
        });

        Ok(Self { watcher, db })
    }
}
```

### Database Manager (Rust)

**Location**: `src-tauri/src/db.rs`

**Responsibilities**:
- Initialize SQLite connection
- Run migrations
- Provide CRUD operations
- Handle transactions

**Key Features**:
- Connection pooling for concurrent access
- WAL mode for better concurrency
- Prepared statements for performance
- Type-safe queries using sqlx

**Example**:
```rust
use sqlx::{SqlitePool, sqlite::SqlitePoolOptions};

pub struct Database {
    pool: SqlitePool,
}

impl Database {
    pub async fn new(db_path: &str) -> Result<Self> {
        let pool = SqlitePoolOptions::new()
            .max_connections(5)
            .connect(&format!("sqlite:{}", db_path))
            .await?;

        // Enable WAL mode
        sqlx::query("PRAGMA journal_mode=WAL")
            .execute(&pool)
            .await?;

        Ok(Self { pool })
    }

    pub async fn insert_screenshot(&self, screenshot: Screenshot) -> Result<String> {
        let id = uuid::Uuid::new_v4().to_string();

        sqlx::query!(
            "INSERT INTO screenshots (id, file_path, filename, taken_at, status)
             VALUES (?, ?, ?, ?, ?)",
            id,
            screenshot.file_path,
            screenshot.filename,
            screenshot.taken_at,
            "pending_ai"
        )
        .execute(&self.pool)
        .await?;

        Ok(id)
    }
}
```

### AI Client (Rust)

**Location**: `src-tauri/src/ai.rs`

**Responsibilities**:
- Call OpenAI API (Vision, Embeddings)
- Handle rate limiting and retries
- Parse AI responses
- Manage API key securely

**Error Handling**:
- Network errors: Retry with exponential backoff
- Rate limits: Queue and wait
- Invalid API key: Notify user
- Parse errors: Log and mark as failed

### Search Engine (Rust)

**Location**: `src-tauri/src/search.rs`

**Responsibilities**:
- Full-text search using FTS5
- Semantic search using sqlite-vss
- Hybrid search (combine FTS + vector)
- Ranking and pagination

**Full-Text Search**:
```sql
SELECT * FROM screenshots_fts
WHERE screenshots_fts MATCH ?
ORDER BY rank
LIMIT 20;
```

**Semantic Search**:
```sql
SELECT s.*,
       vss_distance_l2(e.embedding, ?) as distance
FROM screenshots s
JOIN screenshot_embedding_map m ON s.id = m.screenshot_id
JOIN screenshot_embeddings e ON m.embedding_rowid = e.rowid
WHERE vss_search(e.embedding, ?)
ORDER BY distance
LIMIT 20;
```

### Notification Scheduler (Rust)

**Location**: `src-tauri/src/scheduler.rs`

**Responsibilities**:
- Schedule OS notifications for reminders
- Check every minute for due reminders
- Handle notification clicks (open task)

**Implementation**:
```rust
use tokio::time::{interval, Duration};
use notify_rust::Notification;

pub async fn start_reminder_scheduler(db: Database) {
    let mut interval = interval(Duration::from_secs(60));

    loop {
        interval.tick().await;

        // Check for due reminders
        let reminders = db.get_due_reminders(Utc::now()).await;

        for reminder in reminders {
            Notification::new()
                .summary("Afterthought Reminder")
                .body(&reminder.title)
                .action("open", "Open Task")
                .show()?;

            // Mark as notified
            db.mark_reminder_sent(reminder.id).await;
        }
    }
}
```

## Database Design

See [DATABASE_SCHEMA.sql](./DATABASE_SCHEMA.sql) for complete schema.

**Key Tables**:

1. **screenshots** - Stores screenshot metadata and AI analysis results
2. **tasks** - Actionable items extracted from screenshots
3. **tags** - User-defined tags
4. **screenshot_tags** - Many-to-many relationship
5. **settings** - App settings (single row)
6. **ai_queue** - Pending AI processing jobs

**Indexes**:
- FTS5 virtual table for full-text search
- sqlite-vss for vector search
- B-tree indexes on foreign keys and frequently queried columns

## API Design

### Tauri Commands (Rust → TypeScript)

All backend operations exposed as Tauri commands:

```rust
// src-tauri/src/commands.rs

#[tauri::command]
async fn get_screenshots(
    limit: u32,
    offset: u32,
    category: Option<String>,
) -> Result<Vec<Screenshot>, String> {
    // Implementation
}

#[tauri::command]
async fn search_screenshots(
    query: String,
    use_semantic: bool,
) -> Result<Vec<Screenshot>, String> {
    // Implementation
}

#[tauri::command]
async fn create_task(
    title: String,
    screenshot_id: Option<String>,
    due_date: Option<String>,
) -> Result<Task, String> {
    // Implementation
}

#[tauri::command]
async fn update_settings(
    api_key: Option<String>,
    watched_folders: Option<Vec<String>>,
) -> Result<(), String> {
    // Implementation
}
```

**Frontend Usage**:
```typescript
import { invoke } from '@tauri-apps/api/tauri';

// Get screenshots
const screenshots = await invoke<Screenshot[]>('get_screenshots', {
  limit: 50,
  offset: 0,
  category: 'work',
});

// Search
const results = await invoke<Screenshot[]>('search_screenshots', {
  query: 'invoice from March',
  useSemantics: true,
});
```

## Security

### API Key Storage

**Encryption at Rest**:
- Store OpenAI key in OS keychain
- macOS: Keychain Access
- Windows: Windows Credential Manager
- Use `keyring-rs` crate

```rust
use keyring::Entry;

fn store_api_key(key: &str) -> Result<()> {
    let entry = Entry::new("afterthought", "openai_api_key")?;
    entry.set_password(key)?;
    Ok(())
}

fn get_api_key() -> Result<String> {
    let entry = Entry::new("afterthought", "openai_api_key")?;
    Ok(entry.get_password()?)
}
```

### File System Access

**Sandboxing**:
- Request permissions for screenshot folders
- Validate all file paths
- Prevent directory traversal attacks

### Network Security

**HTTPS Only**:
- All OpenAI API calls over HTTPS
- Certificate validation enabled
- No insecure connections

### Database Security

**SQLite Protection**:
- Database file permissions: 600 (owner read/write only)
- No SQL injection (parameterized queries only)
- Optional encryption at rest (SQLCipher)

## Performance Considerations

### Optimization Strategies

1. **Lazy Loading**: Load thumbnails on-demand
2. **Virtual Scrolling**: Only render visible screenshots
3. **Pagination**: Load 50 screenshots at a time
4. **Connection Pooling**: Reuse SQLite connections
5. **Background Processing**: AI calls in separate thread
6. **Caching**: Cache embeddings and AI results

### Scalability

**Database Size Limits**:
- Tested up to 10,000 screenshots
- Expected performance: <100ms queries
- Auto-archive after 6 months

**Memory Usage**:
- Target: <200MB RAM baseline
- Streaming for large files
- Release resources after processing

## Future Architecture Changes

### Phase 2+

1. **Local LLM Support**:
   - Integrate Ollama for offline processing
   - Fallback to OpenAI for complex analysis

2. **Plugin System**:
   - WASM-based plugins
   - Custom AI prompts
   - Third-party integrations

3. **Optional Cloud Sync**:
   - End-to-end encrypted sync
   - Separate paid service
   - Self-hostable

4. **Multi-device Coordination**:
   - Local network sync (no cloud)
   - Conflict resolution
   - Peer-to-peer sync

---

**Last Updated**: 2025-01-10
