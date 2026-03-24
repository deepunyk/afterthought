use crate::AppState;
use anyhow::{Context, Result};
use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::path::{Path, PathBuf};
use std::sync::mpsc::channel;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::time::sleep;

/// Get the default screenshot folder for the current platform
/// - macOS: ~/Desktop or ~/Pictures/Screenshots
/// - Windows: OneDrive/Pictures/Screenshots or Pictures/Screenshots
fn get_default_screenshot_path() -> PathBuf {
    #[cfg(target_os = "macos")]
    {
        // On macOS, screenshots typically go to Desktop by default
        if let Some(home) = dirs::home_dir() {
            let desktop = home.join("Desktop");
            if desktop.exists() {
                tracing::info!("Default: macOS Desktop folder: {:?}", desktop);
                return desktop;
            }
        }

        // Fallback to Pictures/Screenshots
        if let Some(pictures) = dirs::picture_dir() {
            let screenshots = pictures.join("Screenshots");
            tracing::info!(
                "Default: macOS Pictures/Screenshots folder: {:?}",
                screenshots
            );
            return screenshots;
        }
    }

    #[cfg(target_os = "windows")]
    {
        // First, try OneDrive Pictures/Screenshots folder (common on modern Windows)
        if let Ok(user_profile) = std::env::var("USERPROFILE") {
            let onedrive_screenshots = PathBuf::from(&user_profile)
                .join("OneDrive")
                .join("Pictures")
                .join("Screenshots");

            if onedrive_screenshots.exists() {
                tracing::info!(
                    "Default: OneDrive Screenshots folder: {:?}",
                    onedrive_screenshots
                );
                return onedrive_screenshots;
            }
        }

        // Fall back to standard Pictures/Screenshots folder
        if let Some(pictures) = dirs::picture_dir() {
            let screenshots = pictures.join("Screenshots");
            tracing::info!("Default: Pictures/Screenshots folder: {:?}", screenshots);
            return screenshots;
        }

        // Last resort Windows fallback
        tracing::info!("Default: Using Windows fallback path");
        PathBuf::from("C:\\Users\\Public\\Pictures\\Screenshots")
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        // Linux or other platforms
        if let Some(pictures) = dirs::picture_dir() {
            let screenshots = pictures.join("Screenshots");
            tracing::info!("Using Linux Pictures/Screenshots folder: {:?}", screenshots);
            return screenshots;
        }

        // Ultimate fallback
        dirs::picture_dir().unwrap_or_else(|| PathBuf::from("."))
    }
}

/// Check if a file is an image based on extension
fn is_screenshot(path: &Path) -> bool {
    if let Some(ext) = path.extension() {
        let ext_str = ext.to_string_lossy().to_lowercase();
        matches!(
            ext_str.as_str(),
            "png" | "jpg" | "jpeg" | "bmp" | "gif" | "webp"
        )
    } else {
        false
    }
}

/// Handle new image detection
async fn handle_new_screenshot(
    app_handle: &AppHandle,
    state: &AppState,
    path: &Path,
) -> Result<()> {
    use crate::PendingScreenshot;

    let path_str = path.to_string_lossy().to_string();
    let filename = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown")
        .to_string();

    tracing::info!("New image detected: {}", path_str);

    // Get file size
    let file_size = std::fs::metadata(path).ok().map(|m| m.len() as i64);

    // Generate a unique ID for this pending screenshot
    let pending_id = uuid::Uuid::new_v4().to_string();

    // Store as pending screenshot instead of auto-adding to database
    let pending_screenshot = PendingScreenshot {
        file_path: path_str.clone(),
        filename: filename.clone(),
        file_size,
    };

    // Check if this screenshot was already dismissed
    {
        let dismissed = state.dismissed_screenshots.lock().await;
        if dismissed.contains(&path_str) {
            tracing::info!("Image was previously dismissed, skipping duplicate event");
            return Ok(());
        }
    }

    // Check if this screenshot is already pending (handle duplicate filesystem events)
    {
        let mut pending = state.pending_screenshots.lock().await;

        // Check if we already have a pending screenshot with the same file path
        let already_pending = pending.values().any(|ps| ps.file_path == path_str);

        if already_pending {
            tracing::info!("Image already pending review, skipping duplicate event");
            return Ok(());
        }

        pending.insert(pending_id.clone(), pending_screenshot);
        tracing::info!("✅ Added image to pending review with ID: {}", pending_id);
    }

    // Emit event to main window only (not to transient windows like snipping overlay)
    // This MUST happen before the notification to ensure the modal is ready
    if let Some(main_window) = app_handle.get_webview_window("main") {
        if let Err(e) = main_window.emit(
            "screenshot-pending-review",
            serde_json::json!({
                "id": pending_id,
                "filename": filename,
                "file_path": path_str,
            }),
        ) {
            tracing::warn!("Failed to emit screenshot-pending-review event: {}", e);
        } else {
            tracing::info!("✅ Emitted screenshot-pending-review event");
        }
    }

    // Focus the app window
    use tauri::Manager;
    if let Some(window) = app_handle.get_webview_window("main") {
        if let Err(e) = window.set_focus() {
            tracing::warn!("Failed to focus window: {}", e);
        } else {
            tracing::info!("✅ Window focused");
        }

        // Also try to show and unminimize
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_always_on_top(true);
        // Immediately disable always on top so it doesn't stay on top
        let _ = window.set_always_on_top(false);
    }

    Ok(())
}

/// Scan for existing images in a directory and import them
async fn scan_existing_screenshots(state: &AppState) -> Result<usize> {
    use std::fs;

    // Get the folders to scan from settings
    let paths_to_scan = get_watched_folders(state).await;

    let mut count = 0;
    let db = state.db.lock().await;

    for scan_path in paths_to_scan {
        if let Ok(entries) = fs::read_dir(&scan_path) {
            for entry in entries.flatten() {
                let path = entry.path();

                if path.is_file() && is_screenshot(&path) {
                    let path_str = path.to_string_lossy().to_string();
                    let filename = path
                        .file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or("unknown")
                        .to_string();

                    let file_size = fs::metadata(&path).ok().map(|m| m.len() as i64);

                    // Try to insert with source="initial_scan"
                    if let Ok((_, is_new)) = db
                        .insert_screenshot(&path_str, &filename, file_size, "initial_scan")
                        .await
                    {
                        if is_new {
                            count += 1;
                        }
                    }
                }
            }
        }
    }

    Ok(count)
}

/// Get watched folders from settings, or use default if none configured
pub async fn get_watched_folders(state: &AppState) -> Vec<PathBuf> {
    let db = state.db.lock().await;

    match db.get_settings().await {
        Ok(settings) => {
            // Try to parse watched folders from settings
            if let Ok(folders) = serde_json::from_str::<Vec<String>>(&settings.watched_folders) {
                if !folders.is_empty() {
                    tracing::info!("Found {} configured folder(s) in settings", folders.len());

                    let mut valid_paths = Vec::new();
                    let mut invalid_paths = Vec::new();

                    for folder in folders {
                        let path = PathBuf::from(&folder);
                        if path.exists() {
                            valid_paths.push(path);
                        } else {
                            invalid_paths.push(folder);
                        }
                    }

                    if !invalid_paths.is_empty() {
                        tracing::warn!(
                            "⚠️ {} configured folder(s) don't exist:",
                            invalid_paths.len()
                        );
                        for invalid in &invalid_paths {
                            tracing::warn!("  ❌ {}", invalid);
                        }
                    }

                    if !valid_paths.is_empty() {
                        tracing::info!("✅ Using {} valid folder(s):", valid_paths.len());
                        for path in &valid_paths {
                            tracing::info!("  📁 {:?}", path);
                        }
                        return valid_paths;
                    }

                    tracing::error!(
                        "❌ None of the configured folders exist! Please update settings."
                    );
                    return vec![];
                }
            }
        }
        Err(e) => {
            tracing::warn!("Failed to get settings: {}", e);
        }
    }

    // Fall back to default image path
    tracing::info!("No folders configured in settings, checking default path...");
    let default_path = get_default_screenshot_path();

    if default_path.exists() {
        tracing::info!("✅ Default folder exists: {:?}", default_path);
        vec![default_path]
    } else {
        tracing::error!("❌ Default folder doesn't exist: {:?}", default_path);
        tracing::error!("📝 Please create the folder or configure watched folders in Settings.");

        // Try Pictures folder as last resort
        if let Some(pictures) = dirs::picture_dir() {
            if pictures.exists() {
                tracing::warn!("⚠️ Falling back to Pictures folder: {:?}", pictures);
                tracing::warn!("   (This may capture more images than intended)");
                return vec![pictures];
            }
        }

        tracing::error!("❌ No valid folders to watch! Watcher will not function.");
        vec![]
    }
}

/// Start watching for new images
pub async fn start_watcher(app_handle: AppHandle, state: AppState) -> Result<()> {
    tracing::info!("Starting file watcher...");

    // First, scan for existing images
    tracing::info!("Scanning for existing images...");
    match scan_existing_screenshots(&state).await {
        Ok(count) => {
            if count > 0 {
                tracing::info!("Found and imported {} existing image(s)", count);
            } else {
                tracing::info!("No new images found in initial scan");
            }
        }
        Err(e) => {
            tracing::warn!("Failed to scan for existing images: {}", e);
        }
    }

    // Get folders to watch from settings
    let watch_paths = get_watched_folders(&state).await;

    if watch_paths.is_empty() {
        tracing::error!("========================================");
        tracing::error!("⚠️ FILE WATCHER NOT STARTED");
        tracing::error!("========================================");
        tracing::error!("No folders to watch!");
        tracing::error!("");
        tracing::error!("To fix this:");
        tracing::error!("1. Create the default Screenshots folder, or");
        tracing::error!("2. Configure watched folders in Settings");
        tracing::error!("");
        tracing::error!("The app will continue to work, but won't detect new screenshots.");
        tracing::error!("========================================");
        return Ok(());
    }

    tracing::info!("========================================");
    tracing::info!("📁 WATCHING {} FOLDER(S)", watch_paths.len());
    tracing::info!("========================================");
    for path in &watch_paths {
        tracing::info!("  ✅ {:?}", path);
    }
    tracing::info!("========================================");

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

    // Watch all configured folders
    for watch_path in &watch_paths {
        match watcher.watch(watch_path, RecursiveMode::NonRecursive) {
            Ok(_) => {
                tracing::info!("Successfully started watching: {:?}", watch_path);
            }
            Err(e) => {
                tracing::error!("Failed to watch folder {:?}: {}", watch_path, e);
            }
        }
    }

    tracing::info!("File watcher started successfully");

    // Process events in a loop
    // IMPORTANT: Move the watcher into the task to keep it alive!
    tokio::task::spawn_blocking(move || {
        // Keep watcher alive by moving it here
        let _watcher = watcher;

        tracing::info!("========================================");
        tracing::info!("FILE WATCHER EVENT LOOP STARTED");
        tracing::info!("Watching {} folder(s)", watch_paths.len());
        for path in &watch_paths {
            tracing::info!("  - {:?}", path);
        }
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
                        tracing::info!("   is_image check: {}", is_screenshot_file);

                        if is_screenshot_file {
                            tracing::info!("   ✓✓✓ IMAGE DETECTED: {:?}", path);

                            let app_handle_clone = app_handle.clone();
                            let state_clone = state.clone();
                            let path_clone = path.clone();

                            // Handle in async context
                            tauri::async_runtime::spawn(async move {
                                tracing::info!("Waiting 500ms for file to be fully written...");
                                sleep(Duration::from_millis(500)).await;

                                tracing::info!("Processing image: {:?}", path_clone);
                                if let Err(e) = handle_new_screenshot(
                                    &app_handle_clone,
                                    &state_clone,
                                    &path_clone,
                                )
                                .await
                                {
                                    tracing::error!("❌ Error handling image: {}", e);
                                } else {
                                    tracing::info!("✓ Image successfully processed");
                                }
                            });
                        } else {
                            tracing::info!(
                                "   ✗ Not an image file (wrong extension or not a file)"
                            );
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
