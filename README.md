# Afterthought

> A native desktop app that captures screenshots, automatically extracts meaning using AI, categorizes them, creates actionable tasks/reminders, and reduces context switching.

## Overview

Afterthought is a **local-first, privacy-focused** desktop application for macOS and Windows that transforms your screenshots into actionable insights using AI. Unlike cloud-based alternatives, all your data stays on your machine.

### Key Features

- **Automatic Screenshot Detection** - Monitors your screenshots folder and automatically processes new images
- **AI-Powered Analysis** - Uses OpenAI GPT-4o Vision to extract text, categorize, and identify tasks
- **Smart Task Management** - Automatically creates actionable items from screenshot content
- **Semantic Search** - Find screenshots by meaning, not just keywords
- **Local Storage** - 100% privacy: screenshots and data never leave your computer
- **Cross-Platform** - Native apps for macOS and Windows

### Why Local-First?

- **Privacy**: Your screenshots stay on your machine
- **Speed**: No network latency (except AI calls)
- **Offline**: Fully functional without internet (queues AI processing)
- **Control**: You own your data 100%
- **Cost**: You only pay for your own OpenAI usage

## Quick Start

### Prerequisites

- macOS 11+ or Windows 10+
- OpenAI API key ([Get one here](https://platform.openai.com/api-keys))
- ~500MB disk space

### Installation

**macOS:**
```bash
brew install afterthought
# OR download from https://afterthought.app
```

**Windows:**
```bash
winget install afterthought
# OR download from https://afterthought.app
```

### First Run

1. Launch Afterthought
2. Enter your OpenAI API key in Settings
3. Choose folders to watch (default: ~/Screenshots)
4. Take a screenshot - it will be automatically processed!

## Tech Stack

| Component | Technology |
|-----------|-----------|
| Desktop App | Tauri 2.0 + React |
| Database | SQLite + FTS5 + sqlite-vss |
| AI Processing | OpenAI GPT-4o Vision API |
| File Watching | Tauri fs-watch plugin |
| State Management | Zustand |
| UI Framework | React + TailwindCSS |

See [TECH_STACK.md](./TECH_STACK.md) for detailed rationale.

## Architecture

```
┌─────────────────────────────────────┐
│     Afterthought Desktop App        │
│                                     │
│  ┌──────────┐    ┌──────────────┐ │
│  │  File    │───▶│  SQLite DB   │ │
│  │  Watcher │    │  (Local)     │ │
│  └──────────┘    └──────────────┘ │
│                                     │
│  ┌──────────┐    ┌──────────────┐ │
│  │    UI    │───▶│  AI Queue    │ │
│  │ (React)  │    │  (Background)│ │
│  └──────────┘    └───────┬──────┘ │
└────────────────────────────┼────────┘
                             │
                             ▼
                      ┌─────────────┐
                      │  OpenAI API │
                      │ (User's Key)│
                      └─────────────┘
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for complete system design.

## Development

### For AI Assistants (Claude, etc.)

**👉 Start here: [CLAUDE_CONTEXT.md](./CLAUDE_CONTEXT.md)**

This guide provides:
- What files to read for context
- Where to find next tasks
- How to mark tasks as complete
- Architecture and design references
- Common development tasks

### Setup

```bash
# Clone repository
git clone https://github.com/yourusername/afterthought.git
cd afterthought

# Install dependencies
npm install

# Run in development mode
npm run tauri dev
```

### Project Structure

```
afterthought/
├── src/                    # Frontend (React)
│   ├── components/        # UI components
│   ├── hooks/            # React hooks
│   ├── lib/              # Utilities
│   └── main.tsx          # Entry point
├── src-tauri/             # Backend (Rust)
│   ├── src/
│   │   ├── main.rs       # App entry
│   │   ├── commands.rs   # Tauri commands
│   │   ├── watcher.rs    # File watcher
│   │   ├── db.rs         # Database
│   │   ├── ai.rs         # OpenAI client
│   │   └── search.rs     # Search engine
│   └── Cargo.toml
├── migrations/            # SQL migrations
├── docs/                  # Documentation
└── README.md
```

### Building

```bash
# Build for production
npm run tauri build

# Outputs:
# macOS: src-tauri/target/release/bundle/dmg/
# Windows: src-tauri/target/release/bundle/msi/
```

## Roadmap

### MVP (Weeks 1-6) ✅
- [x] Screenshot detection (macOS)
- [x] AI text extraction & categorization
- [x] Task detection
- [x] Timeline view
- [x] Basic search (FTS5)
- [x] Local task management
- [x] Reminders

### Phase 2 (Weeks 7-12) 🚧
- [ ] Windows support
- [ ] Semantic search (vector embeddings)
- [ ] Smart tagging
- [ ] Deadline prediction
- [ ] Export functionality
- [ ] Dark mode

### Phase 3 (Months 4-6) 📋
- [ ] Advanced AI features
- [ ] Integrations (Todoist, Notion)
- [ ] Custom prompts
- [ ] Local LLM support (offline mode)
- [ ] Plugin system

See [ROADMAP.md](./ROADMAP.md) for detailed timeline.

## Documentation

### For Developers
- **[Claude Context Guide](./CLAUDE_CONTEXT.md)** - Quick start for AI assistants
- **[Project Status](./PROJECT_STATUS.md)** - Current status, what's done, what's next
- [Architecture](./ARCHITECTURE.md) - System design and data flow
- [Tech Stack](./TECH_STACK.md) - Technology choices and rationale
- [Roadmap](./ROADMAP.md) - Development phases and timeline
- [Database Schema](./DATABASE_SCHEMA.sql) - Complete SQLite schema
- [Getting Started](./docs/GETTING_STARTED.md) - Developer setup guide
- [API Reference](./docs/API.md) - Tauri commands reference
- [Contributing](./CONTRIBUTING.md) - How to contribute

## Pricing

| Tier | Price | Features |
|------|-------|----------|
| **Free** | $0 | Full functionality, bring your own OpenAI key |
| **Premium** | $10/mo | Includes OpenAI credits (~500 screenshots/mo) |
| **Lifetime** | $99 | All features forever, lifetime updates |

**OpenAI Costs (if using free tier):**
- ~$0.01-0.03 per screenshot processed
- Example: 50 screenshots/month ≈ $0.50-1.50/month

## Privacy & Security

- **Local-First**: All screenshots and data stored on your machine
- **No Cloud Sync**: Nothing sent to our servers (we don't have servers!)
- **Encrypted API Key**: Your OpenAI key stored in OS keychain
- **Open Source**: Audit the code yourself (coming soon)
- **No Telemetry**: Optional, privacy-respecting analytics only

## FAQ

**Q: Where are my screenshots stored?**
A: Locally in the folder you choose (default: `~/Afterthought`). The app also maintains a SQLite database in your app data folder.

**Q: Do you store my screenshots?**
A: No! Everything stays on your computer. The app only sends images to OpenAI when processing.

**Q: How much does OpenAI cost?**
A: About $0.01-0.03 per screenshot. If you process 50 screenshots/month, expect ~$0.50-1.50/month.

**Q: Can I use it offline?**
A: Yes! The app works offline and queues AI processing for when you reconnect.

**Q: Does it work with existing screenshots?**
A: Yes! Use "Import Folder" to process existing screenshots.

**Q: Can I use a different AI provider?**
A: Not yet, but support for Claude, Gemini, and local LLMs is planned.

## Support

- **Issues**: [GitHub Issues](https://github.com/yourusername/afterthought/issues)
- **Discussions**: [GitHub Discussions](https://github.com/yourusername/afterthought/discussions)
- **Email**: hello@afterthought.app
- **Twitter**: [@afterthought_app](https://twitter.com/afterthought_app)

## License

MIT License - see [LICENSE](./LICENSE) for details.

## Credits

Built with:
- [Tauri](https://tauri.app/) - Desktop app framework
- [OpenAI](https://openai.com/) - AI processing
- [SQLite](https://sqlite.org/) - Database
- [React](https://react.dev/) - UI framework

---

**Made with ❤️ by [Your Name]**

Star this repo if you find it useful!
