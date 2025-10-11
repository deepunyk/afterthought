# PowerShell script to create the database using .NET
$dbPath = Join-Path $env:APPDATA "com.afterthought.app\afterthought.db"
$sqlPath = Join-Path $PSScriptRoot "init_db.sql"

# Create directory if it doesn't exist
$dbDir = Split-Path $dbPath
if (!(Test-Path $dbDir)) {
    New-Item -ItemType Directory -Path $dbDir -Force | Out-Null
}

# Load SQLite assembly (using System.Data.SQLite if available, otherwise skip)
try {
    Add-Type -Path "C:\Windows\Microsoft.NET\assembly\GAC_MSIL\System.Data.SQLite\v4.0_1.0.118.0__db937bc2d44ff139\System.Data.SQLite.dll" -ErrorAction Stop

    $sql = Get-Content $sqlPath -Raw
    $connectionString = "Data Source=$dbPath;Version=3;"
    $connection = New-Object System.Data.SQLite.SQLiteConnection($connectionString)
    $connection.Open()

    $command = $connection.CreateCommand()
    $command.CommandText = $sql
    $command.ExecuteNonQuery() | Out-Null

    $connection.Close()
    Write-Host "Database created successfully at: $dbPath"
} catch {
    Write-Host "Could not create database with .NET. Please run the app once to initialize the database."
    Write-Host "Error: $_"
}
