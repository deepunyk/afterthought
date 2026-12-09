# Afterthought

Stop losing track of the important stuff you screenshot.

Afterthought watches your screenshot folder and stages new captures in a review prompt. When you add a capture to the vault, it analyzes the image and extracts text, categories, and possible tasks. Your library and settings stay on your computer. A screenshot is sent to OpenAI only when it is analyzed.

[![MIT License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Windows | macOS | Linux](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)](#installation)

![Tasks pulled from screenshots, each with a priority, category, due date and reminder](docs/screenshots/tasks.webp)

| New screenshot prompt | One screenshot, one task |
| --- | --- |
| ![The review prompt for a new screenshot](docs/screenshots/pending.webp) | ![A stack trace screenshot with its extracted text and a single task](docs/screenshots/detail.webp) |
| **Search with vague queries** | **The vault** |
| ![Searching for "that webhook error"](docs/screenshots/search.webp) | ![The vault grid of categorized screenshots](docs/screenshots/vault.webp) |

The screenshots use made-up example captures. More on how it works: [Afterthought: Screenshots That Remember](https://www.deepaknayak.online/blog/afterthought-screenshots-that-remember).

---

## What it does

You take a screenshot of something important. Maybe it's a to-do list, a recipe, a calendar invite, or something you want to remember later. Afterthought:

- Shows the new screenshot in a review prompt
- Analyzes it in the background after you add it to the vault
- Sends it to OpenAI's multimodal model (`gpt-6-luna`) to read and understand it
- Extracts any text
- Figures out what category it belongs to (you define these)
- Pulls out actionable tasks if there are any
- Stores everything locally so you can search and manage it

## Why I built this

I screenshot everything. Meeting notes, bugs I need to fix, random ideas, things to buy. But then I never look at them again because they just sit there in a folder. This solves that problem. The AI reads them for me and makes them actually useful.

## Installation

Download the installer for your platform from the [latest release](https://github.com/deepunyk/afterthought/releases/latest):

- **macOS**: `Afterthought_<version>_aarch64.dmg` (Apple Silicon) or `Afterthought_<version>_x64.dmg` (Intel)
- **Windows**: `Afterthought_<version>_x64-setup.exe` or the `.msi`
- **Linux**: `.AppImage`, `.deb` or `.rpm`

The builds aren't code-signed yet. On macOS, right-click the app and choose **Open** the first time. On Windows, choose **More info**, then **Run anyway**.

### Build from source

You need Node.js 22.12+, Rust 1.94+ and the [platform prerequisites](#platform-specific-prerequisites).

```bash
git clone https://github.com/deepunyk/afterthought.git
cd afterthought
npm ci
npm run tauri:build   # installers land in src-tauri/target/release/bundle/
```

By default it watches your Screenshots folder: `C:\Users\YourName\Pictures\Screenshots` on Windows, `~/Pictures/Screenshots` on macOS and Linux.

### First time setup

1. Open Afterthought
2. Complete the short onboarding flow
3. Add your OpenAI API key when prompted ([get one here](https://platform.openai.com/api-keys))
4. Take a screenshot, add it from the review prompt, and let Afterthought analyze it in the background.

**Note**: You can replay onboarding, change watched folders, or enable launch on login later in Settings.

## How much does it cost?

The app is free. You just need an OpenAI API key.

Processing cost depends on screenshot dimensions, extracted text, and output length. The default model is `gpt-6-luna`, OpenAI's efficient model for high-volume tasks. If you want stronger reasoning for difficult screenshots, choose GPT-6 Sol or GPT-6 Astra in Settings. Current per-token rates are shown during setup; OpenAI can change pricing over time.

There is no Afterthought subscription. OpenAI bills API usage to your account.

## Features

### Screenshot review and processing

New screenshots appear in a review prompt. Add one to the vault to start background analysis, or dismiss it. Screenshots already in a watched folder are imported during the initial scan and can be processed from the vault.

If you want it ready right after sign-in, Settings can also register Afterthought to launch on login.

### AI-powered categorization

The app uses `gpt-6-luna` by default to:
- Read text from your screenshots (OCR)
- Categorize them based on rules you define
- Extract actionable tasks with priority levels
- Pull out deadlines and create reminders

### Custom categories

Out of the box, the AI will categorize screenshots for you. But you can define your own categories with custom prompts:

- **Receipts**: "Images containing receipts, invoices, or purchase confirmations"
- **Meetings**: "Screenshots of calendars, meeting invites, or agenda items"
- **Code**: "Programming code, terminal output, or error messages"

Each category can have its own color and you can choose whether it should auto-generate tasks.

### Task management

Tasks extracted from screenshots show up in the Tasks panel. You can:
- Mark them as complete
- Set reminders
- Edit titles and descriptions
- Add your own manual tasks
- Filter by status (pending, done, today, overdue)

The AI figures out priority and due dates when it can.

### Search

Press `Ctrl+K` to search across all your screenshots and tasks. It searches:
- Extracted text
- Categories
- Task titles and descriptions
- Your own notes

### Keyboard shortcuts

Because clicking is slow:

- `Ctrl+K` - Search
- `N` - Create new task
- `J/K` or `↑/↓` - Navigate tasks
- `D` or `Space` - Toggle task completion
- `Enter` - Open selected item
- `Delete` - Delete selected item
- `Esc` - Close modals/cancel actions
- `?` - Show all shortcuts

### Privacy-first

- Your screenshot library, extracted data, and settings are stored locally in SQLite
- No cloud sync or Afterthought-hosted service, and no tracking
- Your OpenAI API key is stored in the local SQLite database with your app settings
- A screenshot is sent to OpenAI only when it is analyzed. OpenAI says API data is not used to train models by default; abuse monitoring logs may retain data for up to 30 days. Read [OpenAI's data controls](https://developers.openai.com/api/docs/guides/your-data).

## Tech details

**Frontend**: React + TypeScript + TailwindCSS
**Backend**: Rust + Tauri 2.0
**Database**: SQLite with embedding-based semantic search
**AI**: OpenAI multimodal API

File watching uses Rust's `notify` crate. Processing happens in a background queue so it doesn't block the UI. The SQLite database is stored in your app data directory.

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) and [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) if you want the implementation details.

## Development

Want to build this yourself or contribute?

```bash
# Clone the repo
git clone https://github.com/deepunyk/afterthought.git
cd afterthought

# Install dependencies
npm ci

# Run in development mode
npm run tauri:dev

# Build for production
npm run tauri:build
```

### Platform-specific prerequisites

**Linux:**
```bash
# Debian/Ubuntu
sudo apt-get update
sudo apt-get install -y libgtk-3-dev libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf

# Arch
sudo pacman -S webkit2gtk base-devel

# Fedora
sudo dnf install webkit2gtk4.1-devel openssl-devel
```

**macOS:**
- Xcode Command Line Tools: `xcode-select --install`

**Windows:**
- Install [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) and the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).

The frontend build requires Node.js 22.12 or newer.
Rust 1.94 or newer is required to build the Tauri backend.

### Building for multiple platforms

The project includes GitHub Actions workflows that automatically build for Windows, macOS (Intel + Apple Silicon), and Linux. You can also build locally:

```bash
# Build for your current platform
npm run tauri:build

# The output will be in src-tauri/target/release/bundle/
# - Windows: .msi and .exe files
# - macOS: .dmg and .app files
# - Linux: .deb and .AppImage files
```

If you're using an AI coding agent, start with [AGENTS.md](./AGENTS.md). Claude users should also load [CLAUDE.md](./CLAUDE.md), and Codex users can use the repo-local skill at [`./.codex/skills/afterthought-feature-builder/SKILL.md`](./.codex/skills/afterthought-feature-builder/SKILL.md).

Before opening a pull request, read [CONTRIBUTING.md](./CONTRIBUTING.md), [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md), and [SECURITY.md](./SECURITY.md).

## Documentation

- [AGENTS.md](./AGENTS.md) - Primary build guidance for AI coding agents
- [CLAUDE.md](./CLAUDE.md) - Claude entrypoint that points at the shared agent docs
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) - System structure and data flow
- [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) - Setup, validation, and common change recipes
- [Repo-local Codex Skill](./.codex/skills/afterthought-feature-builder/SKILL.md) - Project-specific feature-building workflow

## Current limitations

- **Windows only shows basic notifications** - Action buttons on notifications don't work on Windows (Tauri limitation)
- **Only supports OpenAI for now** - Planning to add support for local LLMs and other providers

## FAQ

**Q: Does this work offline?**
A: You can browse existing screenshots and tasks offline, but analysis requires an internet connection to reach OpenAI. Failed background jobs retry a few times and then stop; after reconnecting, process pending screenshots from the vault.

**Q: Can I import existing screenshots?**
A: Yes. Add the folder containing your screenshots in Settings > Watched Folders. Existing files are imported during the initial scan and can be processed individually from the vault.

**Q: What image formats are supported?**
A: PNG, JPG, JPEG, BMP, GIF, and WebP.

**Q: Where is my data stored?**
A: Screenshots stay where you saved them. The database is stored in:
- Windows: `C:\Users\YourName\AppData\Roaming\com.afterthought.app\`
- macOS: `~/Library/Application Support/com.afterthought.app/`
- Linux: `~/.config/com.afterthought.app/`

**Q: Can I export my data?**
A: Not built-in yet, but since everything is in SQLite, you can access the database file directly if needed.

## Support

Found a bug? Have a feature request?

- **Issues**: [github.com/deepunyk/afterthought/issues](https://github.com/deepunyk/afterthought/issues)
- **Discussions**: [github.com/deepunyk/afterthought/discussions](https://github.com/deepunyk/afterthought/discussions)

## Contributing

Contributions are welcome. For setup, validation commands, and pull request expectations, start with [CONTRIBUTING.md](./CONTRIBUTING.md).

Security-sensitive reports should follow [SECURITY.md](./SECURITY.md) instead of public issues.

## License

MIT License - see [LICENSE](./LICENSE) for details.

Use it however you want. Build on it, sell it, whatever. Just don't blame me if something breaks.

---
