use crate::AppState;
use anyhow::{Context, Result};
use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::path::{Path, PathBuf};
use std::sync::mpsc::channel;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::time::sleep;

/// Get the default Windows screenshot folder
/// Checks OneDrive paths first, then falls back to local Pictures folder
fn get_default_screenshot_path() -> PathBuf {
    // First, try OneDrive Pictures folder (common on modern Windows)
    if let Ok(user_profile) = std::env::var("USERPROFILE") {
        let onedrive_screenshots = PathBuf::from(&user_profile)
            .join("OneDrive")
            .join("Pictures")
            .join("Screenshots");

        if onedrive_screenshots.exists() {
            tracing::info!("Using OneDrive Screenshots folder: {:?}", onedrive_screenshots);
            return onedrive_screenshots;
        }
    }

    // Fall back to standard Pictures folder
    if let Some(pictures) = dirs::picture_dir() {
        pictures.join("Screenshots")
    } else {
        PathBuf::from("C:\\Users\\Public\\Pictures\\Screenshots")
    }
}

/// Check if a file is a screenshot based on extension
fn is_screenshot(path: &Path) -> bool {
    if let Some(ext) = path.extension() {
        let ext_str = ext.to_string_lossy().to_lowercase();
        matches!(ext_str.as_str(), "png" | "jpg" | "jpeg" | "bmp" | "gif" | "webp")
    } else {
        false
    }
}

/// Handle new screenshot detection
async fn handle_new_screenshot(
    app_handle: &AppHandle,
    state: &AppState,
    path: &Path,
) -> Result<()> {
    let path_str = path.to_string_lossy().to_string();
    let filename = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown")
        .to_string();

    tracing::info!("New screenshot detected: {}", path_str);

    // Get file size
    let file_size = std::fs::metadata(path).ok().map(|m| m.len() as i64);

    // Try to insert into database with source="watcher"
    let db = state.db.lock().await;
    let insert_result = db
        .insert_screenshot(&path_str, &filename, file_size, "watcher")
        .await;

    let screenshot_id = match insert_result {
        Ok(id) => {
            tracing::info!("✅ New screenshot inserted with ID: {}", id);
            id
        }
        Err(e) => {
            // Check if it's a duplicate (UNIQUE constraint violation)
            let error_msg = e.to_string();
            if error_msg.contains("UNIQUE constraint failed") || error_msg.contains("already exists") {
                tracing::info!("📋 Screenshot already exists in database, skipping (this is normal for duplicate file system events)");
                drop(db);
                return Ok(()); // Silently ignore duplicates - don't emit events again
            } else {
                // Some other error - propagate it
                drop(db);
                return Err(e).context("Failed to insert screenshot");
            }
        }
    };

    drop(db);

    // Emit event to frontend to refresh the screenshot list
    if let Err(e) = app_handle.emit("screenshot-detected", screenshot_id.clone()) {
        tracing::warn!("Failed to emit screenshot-detected event: {}", e);
    } else {
        tracing::info!("✅ Emitted screenshot-detected event");
    }

    tracing::info!("Screenshot registered with ID: {}", screenshot_id);

    // Queue for auto-processing if API key is configured
    if let Err(e) = state.processor.queue_screenshot(screenshot_id.clone(), path_str.clone()).await {
        tracing::warn!("Failed to queue screenshot for auto-processing: {}", e);
    } else {
        tracing::info!("Screenshot queued for auto-processing");
    }

    Ok(())
}

/// Scan for existing screenshots in a directory and import them
async fn scan_existing_screenshots(state: &AppState) -> Result<usize> {
    use std::fs;

    let mut paths_to_scan = Vec::new();

    // Check OneDrive Pictures folder
    if let Ok(user_profile) = std::env::var("USERPROFILE") {
        let onedrive_screenshots = PathBuf::from(&user_profile)
            .join("OneDrive")
            .join("Pictures")
            .join("Screenshots");
        if onedrive_screenshots.exists() {
            paths_to_scan.push(onedrive_screenshots);
        }
    }

    // Check standard Pictures folder
    if let Some(pictures) = dirs::picture_dir() {
        let screenshots = pictures.join("Screenshots");
        if screenshots.exists() {
            paths_to_scan.push(screenshots);
        }
    }

    let mut count = 0;
    let db = state.db.lock().await;

    for scan_path in paths_to_scan {
        if let Ok(entries) = fs::read_dir(&scan_path) {
            for entry in entries.flatten() {
                let path = entry.path();

                if path.is_file() && is_screenshot(&path) {
                    let path_str = path.to_string_lossy().to_string();
                    let filename = path.file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or("unknown")
                        .to_string();

                    let file_size = fs::metadata(&path).ok().map(|m| m.len() as i64);

                    // Try to insert with source="initial_scan" (will fail silently if already exists due to UNIQUE constraint)
                    if db.insert_screenshot(&path_str, &filename, file_size, "initial_scan").await.is_ok() {
                        count += 1;
                    }
                }
            }
        }
    }

    Ok(count)
}

/// Start watching for new screenshots
pub async fn start_watcher(app_handle: AppHandle, state: AppState) -> Result<()> {
    tracing::info!("Starting file watcher...");

    // First, scan for existing screenshots
    tracing::info!("Scanning for existing screenshots...");
    match scan_existing_screenshots(&state).await {
        Ok(count) => {
            if count > 0 {
                tracing::info!("Found and imported {} existing screenshot(s)", count);
            } else {
                tracing::info!("No new screenshots found in initial scan");
            }
        }
        Err(e) => {
            tracing::warn!("Failed to scan for existing screenshots: {}", e);
        }
    }

    let screenshot_path = get_default_screenshot_path();

    // Create directory if it doesn't exist
    if !screenshot_path.exists() {
        tracing::warn!("Screenshot folder doesn't exist: {:?}", screenshot_path);
        tracing::info!("Watching user's Pictures folder instead");
    }

    let watch_path = if screenshot_path.exists() {
        screenshot_path.clone()
    } else {
        dirs::picture_dir().unwrap_or_else(|| PathBuf::from("C:\\Users\\Public\\Pictures"))
    };

    tracing::info!("Watching folder: {:?}", watch_path);

    let (tx, rx) = channel();

    let mut watcher = RecommendedWatcher::new(
        move |res: Result<Event, notify::Error>| {
            if let Ok(event) = res {
                let _ = tx.send(event);
            }
        },
        Config::default()
            .with_poll_interval(Duration::from_secs(2))
            .with_compare_contents(false),
    )
    .context("Failed to create file watcher")?;

    watcher
        .watch(&watch_path, RecursiveMode::NonRecursive)
        .context("Failed to start watching folder")?;

    tracing::info!("File watcher started successfully");

    // Process events in a loop
    // IMPORTANT: Move the watcher into the task to keep it alive!
    tokio::task::spawn_blocking(move || {
        // Keep watcher alive by moving it here
        let _watcher = watcher;

        tracing::info!("========================================");
        tracing::info!("FILE WATCHER EVENT LOOP STARTED");
        tracing::info!("Watching: {:?}", watch_path);
        tracing::info!("Waiting for file system events...");
        tracing::info!("========================================");

        for event in rx {
            // Log EVERY event we receive for debugging
            tracing::info!("🔔 EVENT RECEIVED: {:?}", event);
            tracing::info!("   Event kind: {:?}", event.kind);
            tracing::info!("   Event paths: {:?}", event.paths);

            match event.kind {
                EventKind::Create(_) | EventKind::Modify(_) => {
                    tracing::info!("   ✓ Event is Create or Modify");

                    for path in event.paths {
                        tracing::info!("   Checking path: {:?}", path);
                        tracing::info!("   Path exists: {}", path.exists());
                        tracing::info!("   Is file: {}", path.is_file());

                        if let Some(ext) = path.extension() {
                            tracing::info!("   Extension: {:?}", ext);
                        } else {
                            tracing::info!("   No extension");
                        }

                        let is_screenshot_file = is_screenshot(&path);
                        tracing::info!("   is_screenshot check: {}", is_screenshot_file);

                        if is_screenshot_file {
                            tracing::info!("   ✓✓✓ SCREENSHOT DETECTED: {:?}", path);

                            let app_handle_clone = app_handle.clone();
                            let state_clone = state.clone();
                            let path_clone = path.clone();

                            // Handle in async context
                            tauri::async_runtime::spawn(async move {
                                tracing::info!("Waiting 500ms for file to be fully written...");
                                sleep(Duration::from_millis(500)).await;

                                tracing::info!("Processing screenshot: {:?}", path_clone);
                                if let Err(e) = handle_new_screenshot(
                                    &app_handle_clone,
                                    &state_clone,
                                    &path_clone,
                                )
                                .await
                                {
                                    tracing::error!("❌ Error handling screenshot: {}", e);
                                } else {
                                    tracing::info!("✓ Screenshot successfully processed");
                                }
                            });
                        } else {
                            tracing::info!("   ✗ Not a screenshot file (wrong extension or not a file)");
                        }
                    }
                }
                _ => {
                    tracing::info!("   ✗ Event is NOT Create/Modify, ignoring");
                }
            }
        }

        tracing::error!("========================================");
        tracing::error!("FILE WATCHER EVENT LOOP ENDED");
        tracing::error!("This should never happen!");
        tracing::error!("========================================");
    });

    tracing::info!("File watcher background task spawned successfully");
    Ok(())
}
