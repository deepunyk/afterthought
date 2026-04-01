# Afterthought Architecture

## Overview

Afterthought is a Tauri desktop app that watches screenshot folders, lets the user review new captures, runs AI analysis on accepted screenshots, stores results locally, and exposes the output through a screenshot vault plus a task workspace.

## Main Runtime Pieces

- `src/App.tsx` owns the top-level UI shell, lazy-loaded modals, app event handlers, and screenshot/task selection state.
- `src/components/Onboarding.tsx` is a short first-run activation flow that explains the capture model, collects the OpenAI API key, and hands the user into their first screenshot.
- `src/components/TaskList.tsx` is the main workspace UI for tasks and related screenshot context.
- `src/components/Settings.tsx` manages user settings such as API key, model, watched folders, launch-on-login, identifiers, and snipping configuration.
- `src-tauri/src/main.rs` wires app state, Tauri plugins, commands, launch-on-login registration, the watcher, reminder checker, and snipping shortcut registration.
- `src-tauri/src/commands.rs` exposes the backend API consumed by `invoke(...)` calls from the frontend.
- `src-tauri/src/db.rs` creates the database, runs inline schema setup, and implements screenshot/task/settings/category/search queries.
- `src-tauri/src/ai.rs` builds the OpenAI request, sends image analysis, parses structured JSON, and generates embeddings.
- `src-tauri/src/processor.rs` manages the async screenshot queue, retries, rate limiting, persistence of AI output, and embedding storage.
- `src-tauri/src/watcher.rs` handles initial folder scan plus file-system events and stages new screenshots for user review before import.
- `src-tauri/src/snipping.rs` handles the snipping overlay and shortcut flow.

## Screenshot Lifecycle

1. The watcher scans configured folders on startup and imports previously unseen screenshots as `initial_scan`.
2. New file events are filtered to supported image extensions and converted into pending screenshot entries.
3. The backend emits `screenshot-pending-review`, and the UI shows a review prompt instead of auto-importing immediately.
4. Accepting the prompt inserts the screenshot into SQLite and queues it in the background processor.
5. The processor loads settings and categories, calls OpenAI analysis, stores extracted text/title/category, and optionally inserts tasks.
6. If extracted text exists, the processor also stores an embedding for semantic search.
7. The backend emits `screenshot-processed`, and the frontend reloads screenshots/tasks and shows notifications.

## Data Model

The important persisted entities live in `src-tauri/src/db.rs`.

- `settings`: API key/model, watched folders, launch-on-login preference, user identifiers, onboarding, snipping shortcut/folder, and app preferences
- `screenshots`: file metadata, OCR text, title, category, notes, source, status, timestamps
- `tasks`: screenshot-linked or manual tasks, reminder fields, status, priority, AI confidence
- `custom_categories`: category prompt, color, and whether the category should create tasks
- `screenshot_embeddings`: semantic-search vectors for screenshots

Important detail: runtime schema creation currently happens inside `Database::run_migrations()` in `src-tauri/src/db.rs`. The SQL files in `src-tauri/migrations/` are useful references, but they are not the only source of truth.

## AI Contract

The AI layer is intentionally constrained.

- Default analysis model: `gpt-5.4-nano`
- Embedding model: `text-embedding-3-small`
- `AnalysisResult` expects `extracted_text`, `category`, `title`, `summary`, and `tasks`
- The prompt currently asks for zero or one task only
- Processor fallback logic may create a default review task when a task-creating category yields no explicit task

If you change task extraction semantics, keep `src-tauri/src/ai.rs`, `src-tauri/src/processor.rs`, and the frontend behavior aligned.

## Search

Search works in two modes:

- text search using local SQL `LIKE` queries across screenshot/task data
- semantic search using stored embeddings and cosine similarity

The backend command decides which path to use and then enriches results with task preview data before returning them to the UI.

## Eventing

App behavior depends on a small set of Tauri/window events.

- screenshot detection and processing events keep the UI fresh
- notification click events reopen the relevant screenshot or task
- onboarding, search, keyboard-shortcut, and vault flows are coordinated from the app shell

When adding new events, centralize names in `src/constants/index.ts` on the frontend side and keep emit/listen behavior easy to trace.

## Where To Make Common Changes

- New setting: `src-tauri/src/db.rs`, `src-tauri/src/commands.rs`, `src/components/Settings.tsx`, possibly onboarding
- New backend capability: add a Tauri command in `src-tauri/src/commands.rs` and invoke it from the relevant UI
- New schema field: update the Rust struct, runtime schema setup, and any SQL/reference docs that depend on it
- New AI behavior: update `src-tauri/src/ai.rs` and validate downstream assumptions in processor/UI
- New watcher behavior: update `src-tauri/src/watcher.rs` and manually verify duplicate-event handling plus pending-review UX
