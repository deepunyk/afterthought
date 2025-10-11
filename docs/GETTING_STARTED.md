# Getting Started

This guide will help you get Afterthought up and running on your development machine.

## Prerequisites

Before you begin, ensure you have the following installed:

### Required
- **Node.js** 18+ ([Download](https://nodejs.org/))
- **Rust** 1.70+ ([Install via rustup](https://rustup.rs/))
- **npm** or **yarn** (comes with Node.js)

### Platform-Specific

**macOS:**
- Xcode Command Line Tools: `xcode-select --install`
- macOS 11+ (Big Sur or later)

**Windows:**
- Microsoft Visual Studio C++ Build Tools
- Windows 10/11

## Installation

### 1. Clone the Repository

```bash
git clone https://github.com/yourusername/afterthought.git
cd afterthought
```

### 2. Install Dependencies

```bash
# Install JavaScript dependencies
npm install

# Rust dependencies will be installed automatically by Tauri
```

### 3. Set Up Database

The database will be created automatically on first run, but you can inspect the schema:

```bash
# View schema
cat DATABASE_SCHEMA.sql
```

### 4. Configure Environment (Optional)

Create a `.env.local` file for development:

```bash
# Development environment variables (optional)
TAURI_DEV_HOST=localhost
```

### 5. Run in Development Mode

```bash
npm run tauri dev
```

This will:
1. Start the Vite dev server (frontend)
2. Compile and run the Rust backend
3. Open the app window

**First run takes 2-5 minutes** (Rust compilation). Subsequent runs are much faster.

## Project Structure

```
afterthought/
├── src/                      # Frontend (React)
│   ├── components/          # React components
│   ├── hooks/              # Custom hooks
│   ├── lib/                # Utilities
│   ├── App.tsx             # Main app component
│   └── main.tsx            # Entry point
│
├── src-tauri/               # Backend (Rust)
│   ├── src/
│   │   ├── main.rs         # Tauri app entry
│   │   ├── commands.rs     # Tauri commands (API)
│   │   ├── watcher.rs      # File watcher
│   │   ├── db.rs           # Database operations
│   │   ├── ai.rs           # OpenAI integration
│   │   └── search.rs       # Search engine
│   ├── Cargo.toml          # Rust dependencies
│   └── tauri.conf.json     # Tauri configuration
│
├── docs/                    # Documentation
├── migrations/              # Database migrations
└── README.md
```

## Development Workflow

### Running the App

```bash
# Development mode (hot-reload enabled)
npm run tauri dev

# Build for production
npm run tauri build
```

### Database Management

The SQLite database is stored at:
- **macOS**: `~/Library/Application Support/com.afterthought.app/afterthought.db`
- **Windows**: `%APPDATA%\com.afterthought.app\afterthought.db`

To reset the database during development:
```bash
# macOS
rm ~/Library/Application\ Support/com.afterthought.app/afterthought.db

# Windows
del %APPDATA%\com.afterthought.app\afterthought.db
```

### Adding Tauri Commands

1. Define command in `src-tauri/src/commands.rs`:

```rust
#[tauri::command]
async fn my_command(param: String) -> Result<String, String> {
    Ok(format!("Hello {}", param))
}
```

2. Register in `src-tauri/src/main.rs`:

```rust
tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![my_command])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
```

3. Call from frontend:

```typescript
import { invoke } from '@tauri-apps/api/tauri';

const result = await invoke<string>('my_command', { param: 'World' });
```

## Configuration

### OpenAI API Key

For development, you'll need an OpenAI API key:

1. Get a key from [OpenAI Platform](https://platform.openai.com/api-keys)
2. Launch the app
3. Go to Settings
4. Enter your API key (stored securely in OS keychain)

### Watch Folders

By default, the app watches:
- **macOS**: `~/Desktop` and `~/Screenshots`
- **Windows**: `%USERPROFILE%\Pictures\Screenshots`

You can add custom folders in Settings.

## Testing

### Manual Testing

1. Take a screenshot (Cmd+Shift+4 on macOS, Win+Shift+S on Windows)
2. Wait 2-5 seconds for detection
3. Check app for new screenshot
4. Wait for AI processing (5-10 seconds)
5. Verify extracted text, category, and tasks

### Unit Tests (Coming Soon)

```bash
# Frontend tests
npm test

# Backend tests
cd src-tauri && cargo test
```

## Common Issues

### Issue: App won't start

**Solution**:
```bash
# Clean build artifacts
rm -rf target/
npm run tauri build -- --debug

# Check for errors in console
```

### Issue: File watcher not detecting screenshots

**macOS**:
- Check permissions: System Preferences → Security & Privacy → Files and Folders
- Grant Afterthought access to Desktop/Screenshots

**Windows**:
- Run as Administrator (first time)
- Check Windows Defender isn't blocking

### Issue: OpenAI API errors

**Common causes**:
- Invalid API key
- Insufficient credits
- Rate limit exceeded

**Solution**:
- Verify key in Settings
- Check OpenAI dashboard for usage
- Wait and retry

### Issue: Slow AI processing

**Possible causes**:
- Large screenshot file (>5MB)
- Slow internet connection
- OpenAI API overload

**Solution**:
- App compresses images automatically
- Check internet speed
- Retry later

## Next Steps

Once you have the app running:

1. **Read the Architecture** - [ARCHITECTURE.md](../ARCHITECTURE.md)
2. **Check the Roadmap** - [ROADMAP.md](../ROADMAP.md)
3. **Review Tech Stack** - [TECH_STACK.md](../TECH_STACK.md)
4. **Start Building** - Pick a feature from the roadmap and implement it!

## Getting Help

- **Documentation**: Check `/docs` folder
- **GitHub Issues**: [Report bugs](https://github.com/yourusername/afterthought/issues)
- **Discussions**: [Ask questions](https://github.com/yourusername/afterthought/discussions)

## Contributing

See [CONTRIBUTING.md](../CONTRIBUTING.md) for guidelines.

---

Happy coding!
