# Claude Context Guide - Afterthought Project

> **Purpose**: Quick reference for AI assistants working on this project
> **Last Updated**: 2025-10-10

---

## 🎯 First Steps When Starting Work

### 1. Read These Files for Context (in this order):

1. **PROJECT_STATUS.md** - Current status, what's done, what's next
2. **ARCHITECTURE.md** - System design, data flow, component overview
3. **TECH_STACK.md** - Technology choices and rationale
4. **DATABASE_SCHEMA.sql** - Database structure

### 2. Understanding the Codebase

**Backend (Rust/Tauri):**
- `src-tauri/src/main.rs` - Entry point, app initialization
- `src-tauri/src/db.rs` - Database operations (SQLite)
- `src-tauri/src/watcher.rs` - File system monitoring for screenshots
- `src-tauri/src/ai.rs` - OpenAI GPT-4o Vision integration
- `src-tauri/src/commands.rs` - Tauri commands (frontend ↔ backend bridge)
- `src-tauri/src/processor.rs` - Background auto-processing with rate limiting

**Frontend (React/TypeScript):**
- `src/App.tsx` - Main application component
- `src/components/Settings.tsx` - API key configuration modal
- `src/components/TaskList.tsx` - Task display and management
- `src/components/ScreenshotDetail.tsx` - Full-size screenshot viewer modal
- `src/index.css` - Tailwind v4 design system (dark theme)

**Configuration:**
- `src-tauri/tauri.conf.json` - Tauri app configuration, security settings
- `src-tauri/Cargo.toml` - Rust dependencies
- `package.json` - Node.js dependencies and scripts

---

## 📋 Where to Find Next Tasks

### Primary Source: PROJECT_STATUS.md

**Structure:**
```
## ✅ COMPLETED - What's already done
## 🚧 IN PROGRESS - Currently being worked on
## 📋 TODO - NEXT - What to work on next
## 🐛 KNOWN ISSUES - Bugs that need fixing
```

**How to Use:**
1. Check `## 📋 TODO - NEXT` section for prioritized tasks
2. Look at `## 🐛 KNOWN ISSUES` for bugs to fix
3. Review `## ✅ COMPLETED` to understand what's already built

### When Adding New Features:

1. Check if similar functionality exists in COMPLETED sections
2. Review ARCHITECTURE.md to understand where it fits
3. Look at existing code patterns in similar components
4. Update PROJECT_STATUS.md when done

---

## 🏗️ Architecture & Design References

### Key Architecture Docs:

1. **ARCHITECTURE.md** - Complete system design
   - Component overview
   - Data flow diagrams
   - Technology stack
   - Security considerations

2. **TECH_STACK.md** - Why we chose each technology
   - Tauri 2.0 (Rust + Web)
   - React 19 + TypeScript
   - SQLite database
   - OpenAI GPT-4o Vision

### Design Patterns Used:

**Backend:**
- Async/await throughout (tokio runtime)
- Arc<Mutex<T>> for shared state
- MPSC channels for background processing
- Result<T, E> for error handling

**Frontend:**
- React hooks (useState, useEffect)
- Tauri invoke() for backend calls
- Event listeners for real-time updates
- Component composition pattern

**Database:**
- Foreign keys with CASCADE deletes
- UNIQUE constraints for deduplication
- Timestamps with CURRENT_TIMESTAMP
- Indexed fields for performance

---

## ✅ Where to Mark Tasks as Done

### Update PROJECT_STATUS.md

**When completing a task:**

1. **Move from TODO to COMPLETED:**
   ```markdown
   ## ✅ COMPLETED (Week X - Feature Name)

   | Component | Status | File(s) | Notes |
   |-----------|--------|---------|-------|
   | **Your Feature** | ✅ Complete | `path/to/file.ts` | Brief description |
   ```

2. **Update the status header:**
   ```markdown
   > **Last Updated**: 2025-10-10
   > **Current Phase**: Week X (Feature Name) ✅
   ```

3. **Add to Recent Updates section:**
   ```markdown
   ## 📝 RECENT UPDATES (2025-10-10)
   - ✅ Your completed feature
   ```

4. **Update metrics:**
   ```markdown
   | **Overall Progress** | X% (description) |
   ```

### Don't Forget:

- Remove the task from `## 📋 TODO - NEXT`
- Update `## 🐛 KNOWN ISSUES` if you fixed a bug
- Move `## 🚧 IN PROGRESS` items to completed

---

## 🔧 Common Development Tasks

### Running the App

```bash
# Development mode (hot reload)
npm run tauri:dev

# Build for production
npm run tauri:build
```

### Testing Changes

```bash
# Check Rust code compiles
cd src-tauri && cargo check

# Build Rust with warnings
cargo build

# Run Rust tests
cargo test

# Frontend type checking
npm run type-check
```

### Database

- Location: `src-tauri/afterthought.db` (created on first run)
- Schema: See `DATABASE_SCHEMA.sql`
- Migrations: Auto-run on startup in `db.rs`

---

## 🚨 Critical Things to Know

### 1. File Watcher Lifecycle
- **Must** keep `RecommendedWatcher` in scope or it stops watching
- Currently: Moved into `spawn_blocking` to keep alive
- Location: `src-tauri/src/watcher.rs:192-266`

### 2. OpenAI API Rate Limiting
- Max 10 requests per minute
- Implemented in `processor.rs`
- Don't bypass this - it prevents API issues

### 3. JSON Parsing from OpenAI
- OpenAI sometimes wraps JSON in markdown code blocks
- Use `extract_json_from_response()` in `ai.rs`
- Location: `src-tauri/src/ai.rs:212-228`

### 4. Asset Protocol for Images
- Must use `convertFileSrc()` to display local images
- Asset protocol must be enabled in `tauri.conf.json`
- Location: `src/App.tsx`, `src/components/ScreenshotDetail.tsx`

### 5. Database Initialization
- Database auto-creates on first run
- Migrations run automatically
- UNIQUE constraints used for deduplication
- Location: `src-tauri/src/db.rs:run_migrations()`

---

## 📂 File Organization

```
afterthought/
├── src/                          # Frontend (React/TypeScript)
│   ├── App.tsx                   # Main app component
│   ├── components/               # React components
│   │   ├── Settings.tsx          # API key settings
│   │   ├── TaskList.tsx          # Task management
│   │   └── ScreenshotDetail.tsx  # Screenshot viewer
│   ├── index.css                 # Tailwind v4 design system
│   └── main.tsx                  # React entry point
│
├── src-tauri/                    # Backend (Rust/Tauri)
│   ├── src/
│   │   ├── main.rs               # App entry point
│   │   ├── db.rs                 # Database layer
│   │   ├── watcher.rs            # File system monitoring
│   │   ├── ai.rs                 # OpenAI integration
│   │   ├── commands.rs           # Frontend ↔ Backend bridge
│   │   └── processor.rs          # Background auto-processing
│   ├── Cargo.toml                # Rust dependencies
│   └── tauri.conf.json           # Tauri configuration
│
├── docs/                         # Additional documentation
│   ├── GETTING_STARTED.md        # Developer setup guide
│   ├── CHALLENGES.md             # Technical challenges
│   └── DEPLOYMENT.md             # Build & distribution
│
├── PROJECT_STATUS.md             # 👈 CHECK THIS FIRST
├── ARCHITECTURE.md               # System design
├── TECH_STACK.md                 # Technology choices
├── DATABASE_SCHEMA.sql           # Database structure
├── CLAUDE_CONTEXT.md             # This file
└── README.md                     # Project overview
```

---

## 🎨 Design System

### Colors (Dark Theme)

Defined in `src/index.css` using Tailwind v4 `@theme`:

- **Backgrounds**: `bg-primary`, `bg-secondary`, `bg-tertiary`, `bg-elevated`
- **Text**: `text-primary`, `text-secondary`, `text-tertiary`
- **Borders**: `border-subtle`, `border-emphasis`
- **Accent**: `accent` (purple theme)
- **Status**: `success`, `warning`, `error`, `info`
- **Priorities**: `priority-low`, `priority-medium`, `priority-high`

### Component Patterns

**Buttons:**
- `.btn-primary` - Main actions
- `.btn-secondary` - Secondary actions
- `.btn-ghost` - Subtle actions

**Cards:**
- `.card` - Content containers
- `.card-hover` - Hoverable cards

**Badges:**
- `.badge-success`, `.badge-warning`, `.badge-info`
- `.badge-work`, `.badge-personal`, `.badge-reference`, etc.

**Modals:**
- Fixed overlay with backdrop blur
- Centered content with rounded corners
- Header/Content/Footer structure

---

## 🐛 Debugging Tips

### Backend (Rust)

**Logging:**
- Uses `tracing` crate
- Logs appear in terminal when running `npm run tauri:dev`
- Key log locations:
  - File watcher events: `watcher.rs:196-266`
  - AI processing: `ai.rs`, `processor.rs`
  - Database operations: `db.rs`

**Common Issues:**
- Watcher not detecting: Check terminal logs for events
- OpenAI errors: Check API key in Settings
- Database errors: Check `afterthought.db` exists

### Frontend (React)

**Console Logs:**
- Open DevTools in the Tauri window
- Check console for errors
- Network tab shows Tauri invoke() calls

**Common Issues:**
- Images not displaying: Check `convertFileSrc()` usage
- State not updating: Check `useEffect` dependencies
- API calls failing: Check `invoke()` command names

---

## 🚀 Quick Start Checklist

When starting work on this project:

- [ ] Read `PROJECT_STATUS.md` (current status)
- [ ] Read `ARCHITECTURE.md` (system design)
- [ ] Check `## 📋 TODO - NEXT` section for tasks
- [ ] Review relevant code files for the task
- [ ] Test changes with `cargo check` and `npm run tauri:dev`
- [ ] Update `PROJECT_STATUS.md` when done
- [ ] Commit changes with descriptive message

---

## 📚 Additional Resources

- **Tauri Docs**: https://tauri.app/
- **React Docs**: https://react.dev/
- **Tokio (Async Rust)**: https://tokio.rs/
- **SQLx (Database)**: https://github.com/launchbadge/sqlx
- **Tailwind CSS**: https://tailwindcss.com/

---

**Remember**: Always read `PROJECT_STATUS.md` first to understand current status and next tasks!
