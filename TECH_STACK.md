# Tech Stack

This document explains the technology choices for Afterthought and the rationale behind each decision.

## Summary

| Component | Technology | Why This Choice |
|-----------|-----------|-----------------|
| **Desktop Framework** | Tauri 2.0 | Smaller, faster, more secure than Electron |
| **Frontend** | React 18 + TypeScript | Popular, mature, excellent ecosystem |
| **UI Framework** | TailwindCSS | Utility-first, fast prototyping, small bundle |
| **State Management** | Zustand | Lightweight, simple API, no boilerplate |
| **Backend** | Rust (via Tauri) | Memory safety, performance, great async |
| **Database** | SQLite 3 | Zero config, single file, perfect for local-first |
| **Full-Text Search** | FTS5 (SQLite extension) | Built-in, fast, proven |
| **Vector Search** | sqlite-vss | Local embeddings, no separate server |
| **AI Provider** | OpenAI (GPT-4o, text-embedding-3-small) | Best vision capabilities, affordable |
| **File Watching** | notify (Rust crate) | Cross-platform, battle-tested |
| **HTTP Client** | reqwest | Async, ergonomic, well-maintained |
| **Build Tool** | Vite | Fast dev server, HMR, optimized builds |

## Detailed Rationale

### Desktop Framework: Tauri 2.0

**Alternatives Considered**: Electron, Flutter Desktop, Native (Swift/C#)

| Criteria | Tauri | Electron | Flutter | Native |
|----------|-------|----------|---------|--------|
| Bundle Size | ⭐⭐⭐⭐⭐ 600KB | ⭐ 100MB+ | ⭐⭐⭐ 20MB | ⭐⭐⭐⭐⭐ <5MB |
| Performance | ⭐⭐⭐⭐⭐ Native | ⭐⭐⭐ Good | ⭐⭐⭐⭐ Great | ⭐⭐⭐⭐⭐ Native |
| Security | ⭐⭐⭐⭐⭐ Rust | ⭐⭐⭐ Node.js | ⭐⭐⭐⭐ Dart | ⭐⭐⭐⭐⭐ Native |
| Dev Speed | ⭐⭐⭐⭐ Fast | ⭐⭐⭐⭐⭐ Very Fast | ⭐⭐⭐⭐ Fast | ⭐⭐⭐ Slow |
| Cross-Platform | ⭐⭐⭐⭐⭐ Yes | ⭐⭐⭐⭐⭐ Yes | ⭐⭐⭐⭐⭐ Yes | ⭐ No |
| Ecosystem | ⭐⭐⭐⭐ Good | ⭐⭐⭐⭐⭐ Huge | ⭐⭐⭐ Growing | ⭐⭐⭐⭐ Mature |

**Why Tauri**:
- **Tiny bundle**: 600KB vs 100MB+ (Electron)
- **Memory efficient**: Uses system WebView, not bundling Chromium
- **Fast startup**: Launches in <1 second
- **Secure**: Rust backend prevents memory vulnerabilities
- **Modern**: Built-in updater, code signing, system tray

**Trade-offs**:
- Smaller ecosystem than Electron (but growing)
- Rust learning curve (but worth it)
- Newer technology (v1.0 released 2022, v2.0 in 2024)

---

### Frontend: React 18 + TypeScript

**Alternatives Considered**: Vue, Svelte, Solid.js, Vanilla JS

**Why React**:
- **Popularity**: Largest ecosystem, most libraries
- **Hiring**: Easier to find contributors
- **Stability**: Mature, well-tested
- **TypeScript support**: First-class
- **Hooks**: Clean, functional patterns

**Why TypeScript**:
- **Type safety**: Catch errors at compile time
- **Refactoring**: Safe renaming, auto-complete
- **Documentation**: Types are self-documenting
- **Tauri integration**: Generated TypeScript bindings

**Trade-offs**:
- Larger bundle than Svelte/Solid (but not significant for desktop)
- More boilerplate than Vue composition API

---

### UI Framework: TailwindCSS

**Alternatives Considered**: CSS Modules, Styled Components, Material-UI, Chakra UI

**Why TailwindCSS**:
- **Fast prototyping**: No context switching (HTML + styles)
- **Consistent design**: Design tokens baked in
- **Small production bundle**: Purges unused CSS
- **Customizable**: Easy to theme
- **No CSS naming**: Utility classes prevent naming conflicts

**Components**:
- Custom components (not using pre-built UI libraries)
- Design system tokens (colors, spacing, typography)
- Dark mode support built-in

**Trade-offs**:
- HTML can be verbose (mitigated with components)
- Learning curve for class naming conventions

---

### State Management: Zustand

**Alternatives Considered**: Redux, Jotai, Recoil, React Context

**Why Zustand**:
- **Minimal boilerplate**: No actions, reducers, providers
- **Small bundle**: 1KB gzipped
- **Simple API**: Learn in 5 minutes
- **DevTools**: Redux DevTools compatible
- **TypeScript**: Great type inference

**Example**:
```typescript
import create from 'zustand';

const useStore = create((set) => ({
  screenshots: [],
  loading: false,
  setScreenshots: (screenshots) => set({ screenshots }),
  setLoading: (loading) => set({ loading }),
}));
```

**Trade-offs**:
- Less opinionated than Redux (can be pro or con)
- Fewer middleware options

---

### Backend: Rust (Tauri)

**Alternatives Considered**: Node.js (Electron), Go, C++

**Why Rust**:
- **Memory safety**: No segfaults, no buffer overflows
- **Performance**: Comparable to C++, faster than Node.js
- **Async**: Tokio runtime, excellent async/await
- **Error handling**: Result types force error handling
- **Package manager**: Cargo is excellent
- **Tauri native**: Best integration

**Key Crates**:
- `tokio` - Async runtime
- `sqlx` - Type-safe SQL (compile-time checks)
- `serde` - Serialization/deserialization
- `notify` - File system watching
- `reqwest` - HTTP client
- `keyring` - Secure credential storage

**Trade-offs**:
- Steeper learning curve than JavaScript
- Slower compilation than Go
- Smaller ecosystem than Node.js

---

### Database: SQLite 3

**Alternatives Considered**: PostgreSQL, DuckDB, IndexedDB, LocalStorage

**Why SQLite**:
- **Zero configuration**: No server to run
- **Single file**: Easy backup, portable
- **Reliable**: Most tested database engine
- **Fast**: Optimized for local reads
- **ACID**: Full transaction support
- **Extensions**: FTS5, JSON1, built-in

**SQLite Configuration**:
```sql
PRAGMA journal_mode=WAL;      -- Write-Ahead Logging (better concurrency)
PRAGMA synchronous=NORMAL;    -- Faster writes, safe for local
PRAGMA cache_size=-64000;     -- 64MB cache
PRAGMA foreign_keys=ON;       -- Enforce foreign keys
PRAGMA temp_store=MEMORY;     -- Temp tables in RAM
```

**Trade-offs**:
- No multi-device sync (but that's by design)
- Write concurrency limitations (mitigated with WAL mode)

---

### Full-Text Search: FTS5

**Alternatives Considered**: MeiliSearch, Elasticsearch, Typesense, Custom implementation

**Why FTS5**:
- **Built-in**: Comes with SQLite, no extra dependencies
- **Fast**: Inverted index, optimized for reads
- **Ranking**: Built-in BM25 ranking
- **Flexible**: Custom tokenizers, stop words
- **Small**: No separate server

**Features**:
- Prefix search: `screenshot*`
- Phrase search: `"error message"`
- Boolean operators: `invoice AND march`
- Ranking by relevance

**Trade-offs**:
- Less feature-rich than dedicated search engines
- Limited language support (English-optimized)

---

### Vector Search: sqlite-vss

**Alternatives Considered**: Qdrant, Weaviate, Pinecone, FAISS, ChromaDB

**Why sqlite-vss**:
- **Local**: No separate server to run
- **Integrated**: Works with existing SQLite database
- **Fast enough**: HNSW index, <100ms for 10k vectors
- **Simple**: No cluster management
- **Free**: No API costs

**Embedding Model**:
- **OpenAI text-embedding-3-small**
- 1536 dimensions
- $0.02 per 1M tokens (~$0.0001 per screenshot)

**Trade-offs**:
- Not suitable for >1M vectors (but we won't hit that)
- Slower than dedicated vector databases at scale

---

### AI Provider: OpenAI

**Alternatives Considered**: Claude (Anthropic), Gemini (Google), Local LLMs (Ollama)

**Why OpenAI**:

| Feature | OpenAI GPT-4o | Claude 3.5 Sonnet | Gemini Pro | Local LLM |
|---------|---------------|-------------------|------------|-----------|
| Vision API | ⭐⭐⭐⭐⭐ Best | ⭐⭐⭐⭐ Good | ⭐⭐⭐⭐ Good | ⭐⭐ Basic OCR |
| Cost | $0.01-0.03/img | $0.024/img | $0.0025/img | Free |
| Speed | ⭐⭐⭐⭐ Fast | ⭐⭐⭐⭐ Fast | ⭐⭐⭐⭐⭐ Very Fast | ⭐⭐ Slow |
| Accuracy | ⭐⭐⭐⭐⭐ Excellent | ⭐⭐⭐⭐⭐ Excellent | ⭐⭐⭐⭐ Good | ⭐⭐⭐ OK |
| Availability | Global | Limited regions | Global | Local only |

**Why specifically GPT-4o**:
- Best vision-to-text capabilities
- Good at structured output (JSON)
- Fast inference (~2-5s per image)
- Reasonable cost (~$0.01-0.03 per screenshot)

**Embeddings**: text-embedding-3-small
- 1536 dimensions (good balance)
- $0.02 per 1M tokens (very cheap)
- High quality semantic search

**Future**: Support multiple providers (Claude, Gemini, local LLMs)

---

### File Watching: notify (Rust)

**Alternatives Considered**: watchdog (Python), chokidar (Node.js), inotify/FSEvents directly

**Why notify**:
- **Cross-platform**: Works on macOS, Windows, Linux
- **Abstracts platform differences**:
  - macOS: FSEvents
  - Windows: ReadDirectoryChangesW
  - Linux: inotify
- **Debouncing**: Built-in event debouncing
- **Reliable**: Battle-tested in many projects

**Trade-offs**:
- Occasional false positives (files detected multiple times)
- Platform-specific quirks still leak through sometimes

---

### HTTP Client: reqwest

**Alternatives Considered**: hyper (lower level), ureq, curl

**Why reqwest**:
- **Async**: Built on tokio
- **Ergonomic**: Nice builder API
- **Middleware**: Easy to add retries, logging
- **TLS**: Secure HTTPS by default
- **JSON**: First-class serde integration

**Example**:
```rust
let response = reqwest::Client::new()
    .post("https://api.openai.com/v1/chat/completions")
    .header("Authorization", format!("Bearer {}", api_key))
    .json(&request)
    .timeout(Duration::from_secs(30))
    .send()
    .await?;
```

---

### Build Tool: Vite

**Alternatives Considered**: Webpack, Parcel, esbuild, Rollup

**Why Vite**:
- **Fast dev server**: Native ESM, instant HMR
- **Fast builds**: Rollup-based production builds
- **Simple config**: Minimal setup
- **Tauri integration**: Official Tauri template
- **Modern**: Built for ES modules

**Trade-offs**:
- Newer than Webpack (but stable)
- Smaller plugin ecosystem

---

## Development Tools

### Code Quality

| Tool | Purpose |
|------|---------|
| **ESLint** | Linting JavaScript/TypeScript |
| **Prettier** | Code formatting |
| **rustfmt** | Rust code formatting |
| **clippy** | Rust linter |
| **husky** | Git hooks (pre-commit) |
| **lint-staged** | Run linters on staged files |

### Testing

| Tool | Purpose |
|------|---------|
| **Vitest** | Unit tests (frontend) |
| **Testing Library** | React component tests |
| **cargo test** | Rust unit tests |
| **Playwright** | E2E tests (future) |

### CI/CD

| Tool | Purpose |
|------|---------|
| **GitHub Actions** | CI/CD pipeline |
| **tauri-action** | Build & release automation |
| **Sentry** | Error tracking |

---

## Dependencies Overview

### Rust Dependencies (Cargo.toml)

```toml
[dependencies]
tauri = "2.0"
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"
tokio = { version = "1.35", features = ["full"] }
sqlx = { version = "0.7", features = ["sqlite", "runtime-tokio-native-tls"] }
notify = "6.1"
reqwest = { version = "0.11", features = ["json"] }
keyring = "2.3"
uuid = { version = "1.6", features = ["v4"] }
chrono = "0.4"
base64 = "0.21"
thiserror = "1.0"
```

### JavaScript Dependencies (package.json)

```json
{
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "@tauri-apps/api": "^2.0.0",
    "zustand": "^4.4.7",
    "@tanstack/react-query": "^5.17.9",
    "lucide-react": "^0.303.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.2.1",
    "typescript": "^5.3.3",
    "vite": "^5.0.10",
    "tailwindcss": "^3.4.1",
    "autoprefixer": "^10.4.16",
    "postcss": "^8.4.33",
    "eslint": "^8.56.0",
    "prettier": "^3.1.1",
    "vitest": "^1.1.1"
  }
}
```

---

## Cost Analysis

### Development Costs

| Item | Cost | Frequency |
|------|------|-----------|
| Developer Time | $0 (your time) | - |
| OpenAI API (testing) | ~$5-20 | Monthly |
| GitHub Pro (optional) | $4 | Monthly |

### Production Costs (per developer)

| Item | Cost | Frequency |
|------|------|-----------|
| Domain (afterthought.app) | $20 | Yearly |
| Apple Developer Account | $99 | Yearly |
| Windows Code Signing (optional) | $300 | Yearly |
| Hosting (landing page) | $0 (Vercel free) | - |
| **Total** | **~$120-420** | **Yearly** |

### User Costs

| Item | Cost |
|------|------|
| App Download | Free |
| OpenAI API Usage | ~$0.50-1.50/month (50 screenshots) |

---

## Future Tech Considerations

### Phase 2+

1. **Local LLM Support**:
   - Integrate Ollama
   - Models: Llama 3, Mistral, LLaVA (vision)
   - Use case: Offline mode, privacy-conscious users

2. **Alternative AI Providers**:
   - Anthropic Claude API
   - Google Gemini API
   - Let users choose provider

3. **Database Encryption**:
   - SQLCipher for encrypted database
   - Optional feature for sensitive data

4. **Plugin System**:
   - WASM-based plugins
   - Custom AI prompts
   - Third-party integrations

---

## Conclusion

The tech stack is optimized for:
- **Local-first architecture**: Everything runs on user's machine
- **Performance**: Native speed, small bundle size
- **Privacy**: No cloud servers, user controls data
- **Developer experience**: Modern tools, fast iteration
- **Maintainability**: Type-safe, well-tested technologies

**Key Principle**: Use boring, proven technology where possible (SQLite, React), and modern tools where it makes sense (Tauri, Rust).

---

**Last Updated**: 2025-01-10
