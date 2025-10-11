@echo off
REM Create the database directory
if not exist "%APPDATA%\com.afterthought.app" mkdir "%APPDATA%\com.afterthought.app"

REM Check if database already has source column
echo Checking database schema...

REM Download sqlite3 if not available (using PowerShell)
where sqlite3 >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo SQLite3 not found in PATH. Using PowerShell to create database...
    powershell -ExecutionPolicy Bypass -File "%~dp0create_db.ps1"
) else (
    echo SQLite3 found. Creating/updating database...
    sqlite3 "%APPDATA%\com.afterthought.app\afterthought.db" < "%~dp0init_db.sql"
)

echo Database setup complete!
