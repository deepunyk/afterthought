use crate::AppState;
use anyhow::{Context, Result};
use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::path::{Path, PathBuf};
use std::sync::mpsc::channel;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::time::sleep;

/// Get the default screenshot folder for the current platform
/// - macOS: ~/Desktop or ~/Pictures/Screenshots
/// - Windows: OneDrive/Pictures/Screenshots or Pictures/Screenshots
pub(crate) fn get_default_screenshot_path() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        // On macOS, screenshots typically go to Desktop by default
        if let Some(home) = dirs::home_dir() {
            let desktop = home.join("Desktop");
            if desktop.exists() {
                tracing::info!("Default: macOS Desktop folder: {:?}", desktop);
                return Some(desktop);
            }
        }

        dirs::picture_dir().map(|pictures| {
            let screenshots = pictures.join("Screenshots");
            tracing::info!(
                "Default: macOS Pictures/Screenshots folder: {:?}",
                screenshots
            );
            screenshots
        })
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
                return Some(onedrive_screenshots);
            }
        }

        if let Some(pictures) = dirs::picture_dir() {
            let screenshots = pictures.join("Screenshots");
            tracing::info!("Default: Pictures/Screenshots folder: {:?}", screenshots);
            return Some(screenshots);
        }

        // Last resort Windows fallback
        tracing::info!("Default: Using Windows fallback path");
        Some(PathBuf::from("C:\\Users\\Public\\Pictures\\Screenshots"))
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        dirs::picture_dir().map(|pictures| {
            let screenshots = pictures.join("Screenshots");
            tracing::info!("Using Linux Pictures/Screenshots folder: {:?}", screenshots);
            screenshots
        })
    }
}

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

    let pending_id = uuid::Uuid::new_v4().to_string();

    // Store as pending screenshot instead of auto-adding to database
    let pending_screenshot = PendingScreenshot {
        file_path: path_str.clone(),
        filename: filename.clone(),
    };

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

        let already_pending = pending.values().any(|ps| ps.file_path == path_str);

        if already_pending {
            tracing::info!("Image already pending review, skipping duplicate event");
            return Ok(());
        }

        pending.insert(pending_id.clone(), pending_screenshot);
        tracing::info!("Added image to pending review with ID: {}", pending_id);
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
        }
    }

    if let Err(e) = crate::commands::focus_main_window(app_handle) {
        tracing::warn!("Failed to focus window: {}", e);
    }

    Ok(())
}

async fn scan_existing_screenshots(state: &AppState) -> Result<usize> {
    use std::fs;

    let paths_to_scan = get_watched_folders(state).await;

    let mut count = 0;
    let db = state.db.lock().await;

    for scan_path in paths_to_scan {
        let entries = match fs::read_dir(&scan_path) {
            Ok(entries) => entries,
            Err(error) => {
                tracing::warn!(
                    "Failed to read screenshot folder {:?}: {}",
                    scan_path,
                    error
                );
                continue;
            }
        };

        for entry in entries {
            let entry = match entry {
                Ok(entry) => entry,
                Err(error) => {
                    tracing::warn!("Failed to read an entry in {:?}: {}", scan_path, error);
                    continue;
                }
            };

            let path = entry.path();
            if !path.is_file() || !is_screenshot(&path) {
                continue;
            }

            let path_str = path.to_string_lossy().to_string();
            let filename = path
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("unknown")
                .to_string();

            match db
                .insert_screenshot(&path_str, &filename, "initial_scan")
                .await
            {
                Ok((_, is_new)) => count += usize::from(is_new),
                Err(error) => {
                    tracing::warn!("Failed to import existing screenshot {:?}: {}", path, error);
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
                            "{} configured folder(s) don't exist: {:?}",
                            invalid_paths.len(),
                            invalid_paths
                        );
                    }

                    if !valid_paths.is_empty() {
                        tracing::info!("Using {} valid screenshot folder(s)", valid_paths.len());
                        return valid_paths;
                    }

                    tracing::error!(
                        "None of the configured screenshot folders exist; update Settings."
                    );
                    return vec![];
                }
            }
        }
        Err(e) => {
            tracing::warn!("Failed to get settings: {}", e);
        }
    }

    tracing::info!("No folders configured in settings, checking default path...");
    let Some(default_path) = get_default_screenshot_path() else {
        tracing::error!("Could not determine a default screenshot folder.");
        return vec![];
    };

    if default_path.exists() {
        tracing::info!("Using default screenshot folder: {:?}", default_path);
        vec![default_path]
    } else {
        tracing::warn!(
            "Default screenshot folder doesn't exist: {:?}",
            default_path
        );

        if let Some(pictures) = dirs::picture_dir() {
            if pictures.exists() {
                tracing::warn!(
                    "Using Pictures as a fallback screenshot folder; this may include unrelated images: {:?}",
                    pictures
                );
                return vec![pictures];
            }
        }

        tracing::error!("No valid screenshot folders found; watcher will remain stopped.");
        vec![]
    }
}

pub async fn start_watcher(app_handle: AppHandle, state: AppState) -> Result<()> {
    tracing::info!("Starting file watcher...");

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

    let watch_paths = get_watched_folders(&state).await;

    if watch_paths.is_empty() {
        tracing::error!(
            "File watcher not started: no screenshot folders found. Create the default Screenshots folder or configure folders in Settings."
        );
        return Ok(());
    }

    tracing::info!(
        "Watching {} screenshot folder(s): {:?}",
        watch_paths.len(),
        watch_paths
    );

    let (tx, rx) = channel();

    let mut watcher = RecommendedWatcher::new(
        move |res: Result<Event, notify::Error>| match res {
            Ok(event) => {
                let _ = tx.send(event);
            }
            Err(error) => tracing::warn!("Filesystem watcher error: {}", error),
        },
        Config::default()
            .with_poll_interval(Duration::from_secs(2))
            .with_compare_contents(false),
    )
    .context("Failed to create file watcher")?;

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

    tokio::task::spawn_blocking(move || {
        // Keep watching active while the receiver processes events.
        let _watcher = watcher;

        tracing::info!("Watching {} screenshot folder(s)", watch_paths.len());

        for event in rx {
            match event.kind {
                EventKind::Create(_) | EventKind::Modify(_) => {
                    for path in event.paths {
                        if !is_screenshot(&path) {
                            continue;
                        }

                        let app_handle_clone = app_handle.clone();
                        let state_clone = state.clone();

                        tauri::async_runtime::spawn(async move {
                            sleep(Duration::from_millis(500)).await;

                            if let Err(error) =
                                handle_new_screenshot(&app_handle_clone, &state_clone, &path).await
                            {
                                tracing::error!(
                                    "Failed to handle screenshot {:?}: {}",
                                    path,
                                    error
                                );
                            }
                        });
                    }
                }
                _ => {}
            }
        }

        tracing::error!("Screenshot file watcher event stream closed");
    });

    tracing::info!("File watcher background task spawned successfully");
    Ok(())
}
