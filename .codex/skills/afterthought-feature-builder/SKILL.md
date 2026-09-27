---
name: afterthought-feature-builder
description: Build or refactor features in the Afterthought Tauri desktop application. Use when working on screenshot ingestion, AI analysis, task extraction, settings, search, watcher/snipping flows, or any change that needs repo-specific guidance across React, Rust, SQLite, and Tauri.
---

# Afterthought Feature Builder

## Quick Start

1. Read `AGENTS.md`.
2. Open `docs/ARCHITECTURE.md` for system shape.
3. Open `docs/DEVELOPMENT.md` for validation and change recipes.
4. Use `references/feature-workflow.md` as the implementation checklist.

## Working Rules

- Trace the existing flow before editing. Most features cross the UI, the Tauri command boundary, and backend persistence.
- Keep frontend types, Rust structs, and command payloads aligned.
- Treat `src-tauri/src/db.rs` as the runtime schema source of truth.
- Keep screenshot analysis changes aligned across `src-tauri/src/ai.rs`, `src-tauri/src/processor.rs`, and the UI.
- When changing the default OpenAI model, update the runtime settings migration, onboarding/settings defaults, model catalog, and user-facing docs together. Confirm image input, API endpoint, request parameters, and current token prices in official OpenAI docs.
- Preserve the pending screenshot review flow unless the task is explicitly changing product behavior.
- Validate the smallest relevant commands first, then run the full build/test checks before finishing larger work.

## Code Map

- `src/`: React app shell, components, types, constants, utilities
- `src-tauri/src/commands.rs`: frontend/backend boundary
- `src-tauri/src/db.rs`: settings, screenshots, tasks, categories, embeddings
- `src-tauri/src/ai.rs`: prompt contract and OpenAI integration
- `src-tauri/src/processor.rs`: queue, retries, embeddings, task creation
- `src-tauri/src/watcher.rs`: watched folders and pending-review import flow
- `src-tauri/src/snipping.rs`: snipping overlay and shortcut handling
- `src-tauri/src/main.rs`: plugin setup for watcher, notifications, shortcuts, and OS-integrated settings such as launch-on-login

## Validation

- `npm run build`
- `cd src-tauri && cargo test`
- `cd src-tauri && cargo fmt -- --check`
- `cd src-tauri && cargo clippy -- -D warnings`

If watcher, AI, settings, onboarding, search, or snipping behavior changed, also run the app and smoke-test that path.
