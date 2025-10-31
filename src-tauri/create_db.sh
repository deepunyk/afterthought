#!/bin/bash
# Cross-platform database setup script for macOS and Linux

# Determine the config directory based on OS
if [[ "$OSTYPE" == "darwin"* ]]; then
    # macOS
    CONFIG_DIR="$HOME/Library/Application Support/com.afterthought.app"
elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
    # Linux
    CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/com.afterthought.app"
else
    echo "Unsupported operating system: $OSTYPE"
    exit 1
fi

DB_PATH="$CONFIG_DIR/afterthought.db"
SQL_PATH="$(dirname "$0")/init_db.sql"

echo "Setting up database..."
echo "Config directory: $CONFIG_DIR"
echo "Database path: $DB_PATH"

# Create the config directory if it doesn't exist
mkdir -p "$CONFIG_DIR"

# Check if sqlite3 is available
if command -v sqlite3 &> /dev/null; then
    echo "SQLite3 found. Creating/updating database..."
    sqlite3 "$DB_PATH" < "$SQL_PATH"
    echo "Database setup complete!"
else
    echo "Warning: sqlite3 not found in PATH."
    echo "The application will create the database automatically on first run."
    echo ""
    echo "To install sqlite3:"
    if [[ "$OSTYPE" == "darwin"* ]]; then
        echo "  macOS: brew install sqlite"
    else
        echo "  Linux: sudo apt-get install sqlite3  (Debian/Ubuntu)"
        echo "         sudo yum install sqlite       (RedHat/CentOS)"
        echo "         sudo pacman -S sqlite         (Arch)"
    fi
fi
