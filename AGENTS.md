# Afterthought Agent Guide

Start here before making code changes.

For non-trivial feature work, load the repo-local skill at `.codex/skills/afterthought-feature-builder/SKILL.md`.
For cross-cutting changes, also read `docs/ARCHITECTURE.md` and `docs/DEVELOPMENT.md`.

## Product Intent

Afterthought is a local-first desktop app that turns screenshots into searchable records and actionable tasks.

Optimize for:
- low-friction capture
- trustworthy extraction
- minimal noise
- local persistence
- fast scanability in the UI

## Stack

- Frontend: React 19, TypeScript, Vite, Tailwind CSS 4
- Desktop shell: Tauri 2
- Backend: Rust
- Storage: SQLite via SQLx
- AI: OpenAI chat completions for screenshot analysis, embeddings for semantic search

## Code Map

- `src/App.tsx`: app shell, modal orchestration, event wiring, screenshot/task detail flow
- `src/components/`: UI surfaces such as task list, settings, onboarding, search, snipping overlay
- `src/constants/index.ts`: event names, limits, shared UI constants
- `src/types/index.ts`: frontend payload types from Tauri commands/events
- `src/utils/`: date, category, event, task, and logging helpers
- `src-tauri/src/main.rs`: Tauri bootstrap, state wiring, plugin registration, background services
- `src-tauri/src/commands.rs`: Tauri command boundary used by the frontend
- `src-tauri/src/db.rs`: runtime schema, settings model, CRUD, search, embeddings storage
- `src-tauri/src/ai.rs`: OpenAI request building, prompt contract, JSON parsing, embeddings
- `src-tauri/src/processor.rs`: background queue, retries, rate limiting, post-analysis persistence
- `src-tauri/src/watcher.rs`: watched-folder detection, pending-review flow, initial scan
- `src-tauri/src/snipping.rs`: snipping overlay and shortcut flow

## Change Rules

- Keep the command boundary in `src-tauri/src/commands.rs`; do not call database code directly from the frontend.
- When adding a field shared across frontend/backend, update `src/types/index.ts`, the Rust structs, and the command payloads together.
- When changing settings, update `Settings` in `src-tauri/src/db.rs`, the related commands, and the settings/onboarding UI.
- When changing the database schema, treat `src-tauri/src/db.rs` as the runtime source of truth. Keep SQL reference files in sync if they matter to the workflow.
- When changing screenshot analysis, keep the `AnalysisResult` JSON contract aligned across `src-tauri/src/ai.rs`, `src-tauri/src/processor.rs`, and the UI expectations.
- The current extraction flow is intentionally conservative: the model returns zero or one task, and backend fallback logic may create a review task for task-creating categories.
- Do not bypass the pending screenshot review flow in `src-tauri/src/watcher.rs` unless the product behavior is being deliberately changed.
- Do not hand-edit build output in `dist/`, `src-tauri/target/`, or dependencies in `node_modules/`.

## Validation

Run the smallest relevant set plus the full set before large merges:

- `npm run build`
- `cd src-tauri && cargo test`
- `cd src-tauri && cargo fmt -- --check`
- `cd src-tauri && cargo clippy -- -D warnings`

If you touch watcher, AI, search, onboarding, settings, or snipping flows, also do a manual smoke test in `npm run tauri:dev`.

## Docs To Keep Current

Update these when behavior changes:

- `README.md`
- `docs/ARCHITECTURE.md`
- `docs/DEVELOPMENT.md`
- `.codex/skills/afterthought-feature-builder/SKILL.md`
