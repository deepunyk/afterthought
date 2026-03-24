# Afterthought Feature Workflow

## Before Editing

- Read `AGENTS.md`
- Read `docs/ARCHITECTURE.md`
- Read `docs/DEVELOPMENT.md`
- Identify whether the change touches UI, commands, database, AI, watcher, or snipping

## File Selection Guide

- Settings work: `src/components/Settings.tsx`, `src-tauri/src/commands.rs`, `src-tauri/src/db.rs`
- Screenshot/task UI work: `src/App.tsx`, `src/components/TaskList.tsx`, `src/components/UnifiedDetail.tsx`, `src/types/index.ts`
- AI behavior: `src-tauri/src/ai.rs`, `src-tauri/src/processor.rs`
- Search: `src/components/Search.tsx`, `src-tauri/src/commands.rs`, `src-tauri/src/db.rs`
- Watcher import flow: `src-tauri/src/watcher.rs`, `src/components/PendingScreenshotPrompt.tsx`
- Snipping tool: `src/components/SnippingOverlay.tsx`, `src-tauri/src/snipping.rs`

## Guardrails

- Keep payload shapes aligned across TypeScript and Rust
- Preserve the zero-or-one-task AI output contract unless the feature intentionally changes it
- Treat `src-tauri/src/db.rs` as the runtime schema authority
- Do not edit generated directories like `dist/` or `src-tauri/target/`

## Finish Checklist

- Run `npm run build`
- Run Rust validation commands when backend code changed
- Smoke-test changed runtime flows in `npm run tauri:dev`
- Update `README.md`, `docs/ARCHITECTURE.md`, or `docs/DEVELOPMENT.md` if behavior changed
