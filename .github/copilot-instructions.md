# Afterthought Copilot Instructions

Follow `AGENTS.md` as the primary project guide.

## Architecture

- React + TypeScript frontend in `src/`
- Tauri + Rust backend in `src-tauri/src/`
- SQLite schema and queries in `src-tauri/src/db.rs`
- OpenAI analysis prompt and JSON contract in `src-tauri/src/ai.rs`
- Background processing and embeddings in `src-tauri/src/processor.rs`
- Folder watching and pending-review flow in `src-tauri/src/watcher.rs`

## Expectations

- Keep changes aligned across frontend types, Tauri commands, and Rust structs.
- Put frontend/backend boundary changes in `src-tauri/src/commands.rs`.
- Treat `src-tauri/src/db.rs` as the runtime schema source of truth.
- Preserve the conservative screenshot-analysis contract unless the feature explicitly changes it.
- Avoid editing generated output in `dist/`, `src-tauri/target/`, and `node_modules/`.

## Validation

- `npm run build`
- `cd src-tauri && cargo test`
- `cd src-tauri && cargo fmt -- --check`
- `cd src-tauri && cargo clippy -- -D warnings`
