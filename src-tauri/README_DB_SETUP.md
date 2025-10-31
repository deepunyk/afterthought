# Database Setup Scripts

This directory contains optional database initialization scripts for manual setup. **These scripts are not required** - the application will automatically create and initialize the database on first run.

## Scripts

### Windows
- `create_db.bat` - Batch script for Windows
- `create_db.ps1` - PowerShell script for Windows (fallback if sqlite3 not in PATH)

### macOS / Linux
- `create_db.sh` - Bash script for Unix-like systems

## Usage

These scripts are only useful if you want to manually create the database before running the application.

**Windows:**
```cmd
cd src-tauri
create_db.bat
```

**macOS / Linux:**
```bash
cd src-tauri
chmod +x create_db.sh
./create_db.sh
```

## Database Locations

The database will be created at:

- **Windows:** `%APPDATA%\com.afterthought.app\afterthought.db`
- **macOS:** `~/Library/Application Support/com.afterthought.app/afterthought.db`
- **Linux:** `~/.config/com.afterthought.app/afterthought.db`

## Automatic Initialization

The Rust application automatically handles database initialization using the `init_db.sql` schema. The scripts here are provided for convenience and testing purposes only.

See `src/db.rs` for the automatic migration and initialization code.
