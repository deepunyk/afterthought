use crate::AppState;
use image::DynamicImage;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager, State};
use xcap::Monitor;

/// Screen capture functionality for the snipping tool
pub struct ScreenCapture;

impl ScreenCapture {
    /// Save capture to watched folder
    pub async fn save_to_watched_folder(
        image: DynamicImage,
        watched_folder: PathBuf,
    ) -> Result<PathBuf, Box<dyn std::error::Error>> {
        let timestamp = chrono::Local::now().format("%Y%m%d_%H%M%S");
        let filename = format!("afterthought_snip_{}.png", timestamp);
        let filepath = watched_folder.join(filename);

        image.save(&filepath)?;

        Ok(filepath)
    }
}

/// Tauri command to capture a region of the screen from pre-captured image
#[tauri::command]
pub async fn capture_snip_region(
    app: AppHandle,
    state: State<'_, AppState>,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    notes: Option<String>,
) -> Result<String, String> {
    tracing::info!(
        "Capturing region: x={}, y={}, width={}, height={}",
        x,
        y,
        width,
        height
    );

    // Get the pre-captured full-screen image from state
    let mut capture_lock = state.snipping_capture.lock().await;
    let full_screen = match capture_lock.take() {
        Some(img) => {
            tracing::info!("Successfully retrieved pre-captured full screen image");
            img
        }
        None => {
            tracing::error!("CRITICAL: No pre-captured screen found in state!");
            tracing::error!("  This means the capture was either:");
            tracing::error!("  1. Never stored when overlay was shown");
            tracing::error!("  2. Already consumed by a previous call");
            tracing::error!("  3. Cleared when overlay was closed");
            drop(capture_lock);
            return Err(
                "No pre-captured screen found - please try taking the screenshot again".to_string(),
            );
        }
    };
    drop(capture_lock);

    tracing::info!("Using pre-captured full screen image");

    // Clone everything we need for the background task before spawning
    let app_clone = app.clone();
    let state_clone = state.inner().clone();
    let notes_clone = notes.clone();

    // Spawn background task to do all the heavy work (file I/O, database, AI processing)
    // This allows the UI to close immediately - NO BLOCKING OPERATIONS before this
    tauri::async_runtime::spawn(async move {
        tracing::info!("Background task started for capture processing");
        let notes = notes_clone;

        // Crop the region from the pre-captured image (moved into background task)
        let img_width = full_screen.width();
        let img_height = full_screen.height();

        // Ensure coordinates are within bounds
        let x_bounded = x.max(0) as u32;
        let y_bounded = y.max(0) as u32;
        let width_bounded = width.min(img_width.saturating_sub(x_bounded));
        let height_bounded = height.min(img_height.saturating_sub(y_bounded));

        let image = full_screen.crop_imm(x_bounded, y_bounded, width_bounded, height_bounded);

        // Generate filename FIRST so we can add to dismissed set before saving
        let timestamp = chrono::Local::now().format("%Y%m%d_%H%M%S");
        let filename = format!("afterthought_snip_{}.png", timestamp);

        // Get snipping folder from settings
        let db = state_clone.db.lock().await;
        let settings = match db.get_settings().await {
            Ok(s) => s,
            Err(e) => {
                tracing::error!("CRITICAL: Failed to get settings in background task: {}", e);
                return;
            }
        };
        tracing::info!("Retrieved settings successfully");

        // Determine which folder to use: snipping_folder if set, otherwise first watched folder
        let target_folder = if let Some(snipping_folder) = settings.snipping_folder {
            snipping_folder
        } else {
            // Parse watched folders from JSON
            let watched_folders: Vec<String> = match serde_json::from_str(&settings.watched_folders)
            {
                Ok(folders) => folders,
                Err(e) => {
                    tracing::error!(
                        "CRITICAL: Failed to parse watched folders: {} (raw: {})",
                        e,
                        settings.watched_folders
                    );
                    return;
                }
            };

            // Get first folder from the list
            match watched_folders.first() {
                Some(folder) => folder.clone(),
                None => {
                    tracing::error!(
                        "CRITICAL: No watched folders configured - cannot save screenshot"
                    );
                    return;
                }
            }
        };

        let watched_folder_path = PathBuf::from(target_folder.clone());
        tracing::info!("Using target folder: {}", target_folder);

        // Ensure the directory exists
        if !watched_folder_path.exists() {
            if let Err(e) = std::fs::create_dir_all(&watched_folder_path) {
                tracing::error!("Failed to create watched folder: {}", e);
                return;
            }
        }

        // Build full filepath using pre-generated filename
        let filepath = watched_folder_path.join(&filename);
        let filepath_str = filepath.to_string_lossy().to_string();

        // CRITICAL: Add to dismissed set BEFORE saving file to prevent race with watcher
        {
            let mut dismissed = state_clone.dismissed_screenshots.lock().await;
            dismissed.insert(filepath_str.clone());
            tracing::info!(
                "Added snip to dismissed set BEFORE saving: {}",
                filepath_str
            );
        }

        // Now save the file - watcher will see it's in dismissed set and skip
        if let Err(e) = image.save(&filepath) {
            tracing::error!("Failed to save screenshot: {}", e);
            // Remove from dismissed set since save failed
            let mut dismissed = state_clone.dismissed_screenshots.lock().await;
            dismissed.remove(&filepath_str);
            return;
        }

        tracing::info!("Screenshot saved to: {:?}", filepath);

        // Get file size
        let file_size = std::fs::metadata(&filepath).ok().map(|m| m.len() as i64);

        // Insert into database with source="manual" (snipping tool is manual user action)
        let (screenshot_id, is_new) = match db
            .insert_screenshot(&filepath_str, &filename, file_size, "manual")
            .await
        {
            Ok(result) => result,
            Err(e) => {
                tracing::error!("CRITICAL: Failed to insert screenshot into database");
                tracing::error!("  Error: {:?}", e);
                tracing::error!("  File path: {}", filepath_str);
                tracing::error!("  Filename: {}", filename);
                // Remove from dismissed set since processing failed
                let mut dismissed = state_clone.dismissed_screenshots.lock().await;
                dismissed.remove(&filepath_str);
                tracing::error!("  Removed from dismissed set to allow retry");
                return;
            }
        };

        tracing::info!(
            "Snip inserted into database with ID: {}, is_new: {}",
            screenshot_id,
            is_new
        );

        // Update notes if provided
        if let Some(notes_text) = notes {
            if !notes_text.trim().is_empty() {
                if let Err(e) = db
                    .update_screenshot_notes(&screenshot_id, &notes_text)
                    .await
                {
                    tracing::error!("Failed to update notes: {}", e);
                } else {
                    tracing::info!("Updated notes for screenshot: {}", screenshot_id);
                }
            }
        }

        // Check if screenshot needs processing (status is pending_ai) BEFORE dropping db
        let needs_processing = if is_new {
            true
        } else {
            // If not new, check if it still needs processing
            match db.get_screenshot_status(&screenshot_id).await {
                Ok(Some(status)) => status == "pending_ai",
                _ => false,
            }
        };

        drop(db);

        // Emit event to main window only (not the snipping overlay which is already closed)
        if let Some(main_window) = app_clone.get_webview_window("main") {
            if let Err(e) = main_window.emit("screenshot-detected", screenshot_id.clone()) {
                tracing::warn!("Failed to emit screenshot-detected event: {}", e);
            }
        } else {
            tracing::debug!("Main window not found, skipping screenshot-detected event");
        }

        // Queue for processing (always queue, even if not new, to ensure snips are processed)
        if needs_processing {
            if let Err(e) = state_clone
                .processor
                .queue_screenshot(screenshot_id.clone(), filepath_str.clone())
                .await
            {
                tracing::warn!("Failed to queue screenshot for processing: {}", e);
            } else {
                tracing::info!(
                    "Queued snip for AI processing: {} (is_new: {})",
                    screenshot_id,
                    is_new
                );
            }
        } else {
            tracing::info!(
                "Screenshot already processed or processing: {}",
                screenshot_id
            );
        }

        // Clean up the temp preview file
        let temp_dir = std::env::temp_dir();
        let temp_path = temp_dir.join("afterthought_snipping_preview.jpg");
        if temp_path.exists() {
            let _ = std::fs::remove_file(&temp_path);
        }
    });

    // Return immediately - let the background task handle everything
    Ok("Processing in background".to_string())
}

/// Tauri command to capture a region of the screen directly (no pre-capture)
#[tauri::command]
pub async fn capture_snip_region_direct(
    app: AppHandle,
    state: State<'_, AppState>,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    notes: Option<String>,
) -> Result<String, String> {
    tracing::info!(
        "Capturing region directly: x={}, y={}, width={}, height={}",
        x,
        y,
        width,
        height
    );

    // Get cursor position to determine which monitor to capture
    let cursor_pos = app
        .cursor_position()
        .map_err(|e| format!("Failed to get cursor position: {}", e))?;

    // Get scale factor first (before any async operations)
    let scale = app
        .primary_monitor()
        .map_err(|e| format!("Failed to get primary monitor: {}", e))?
        .ok_or("No primary monitor found")?
        .scale_factor();

    // Capture the screen and extract all data before any await
    let full_screen = {
        // Find the monitor at the cursor position
        let monitor = Monitor::from_point(cursor_pos.x as i32, cursor_pos.y as i32)
            .map_err(|e| format!("Failed to get monitor at cursor position: {}", e))?;

        let _mon_x = monitor
            .x()
            .map_err(|e| format!("Failed to get monitor x: {}", e))?;
        let _mon_y = monitor
            .y()
            .map_err(|e| format!("Failed to get monitor y: {}", e))?;

        tracing::info!("Capturing monitor at position ({}, {})", _mon_x, _mon_y);

        // Capture the full screen
        let full_screen_img = monitor
            .capture_image()
            .map_err(|e| format!("Failed to capture screen: {}", e))?;

        let full_screen_dynamic = DynamicImage::ImageRgba8(full_screen_img);

        // Return everything and drop monitor here
        full_screen_dynamic
    };

    let physical_x = (x as f64 * scale).round() as i32;
    let physical_y = (y as f64 * scale).round() as i32;
    let physical_width = (width as f64 * scale).round() as u32;
    let physical_height = (height as f64 * scale).round() as u32;

    tracing::info!(
        "Physical coordinates: x={}, y={}, width={}, height={} (scale={})",
        physical_x,
        physical_y,
        physical_width,
        physical_height,
        scale
    );

    // Crop the region from the captured image
    let img_width = full_screen.width();
    let img_height = full_screen.height();

    // Ensure coordinates are within bounds
    let x_bounded = physical_x.max(0) as u32;
    let y_bounded = physical_y.max(0) as u32;
    let width_bounded = physical_width.min(img_width.saturating_sub(x_bounded));
    let height_bounded = physical_height.min(img_height.saturating_sub(y_bounded));

    let image = full_screen.crop_imm(x_bounded, y_bounded, width_bounded, height_bounded);

    // Get snipping folder from settings
    let db = state.db.lock().await;
    let settings = db
        .get_settings()
        .await
        .map_err(|e| format!("Failed to get settings: {}", e))?;

    // Determine which folder to use: snipping_folder if set, otherwise first watched folder
    let target_folder = if let Some(snipping_folder) = settings.snipping_folder {
        snipping_folder
    } else {
        // Parse watched folders from JSON
        let watched_folders: Vec<String> = serde_json::from_str(&settings.watched_folders)
            .map_err(|e| format!("Failed to parse watched folders: {}", e))?;

        // Get first folder from the list
        watched_folders
            .first()
            .ok_or_else(|| "No watched folders configured".to_string())?
            .clone()
    };

    let watched_folder_path = PathBuf::from(target_folder);

    // Ensure the directory exists
    if !watched_folder_path.exists() {
        std::fs::create_dir_all(&watched_folder_path)
            .map_err(|e| format!("Failed to create watched folder: {}", e))?;
    }

    // Save to watched folder (this will trigger the existing file watcher)
    let filepath = ScreenCapture::save_to_watched_folder(image, watched_folder_path)
        .await
        .map_err(|e| format!("Failed to save screenshot: {}", e))?;

    tracing::info!("Screenshot saved to: {:?}", filepath);

    let filepath_str = filepath.to_string_lossy().to_string();
    let filename = filepath
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown.png")
        .to_string();

    // Add to dismissed set to prevent showing the "new image detected" modal
    {
        let mut dismissed = state.dismissed_screenshots.lock().await;
        dismissed.insert(filepath_str.clone());
        tracing::info!("Added snip to dismissed set: {}", filepath_str);
    }

    // Get file size
    let file_size = std::fs::metadata(&filepath).ok().map(|m| m.len() as i64);

    // Insert into database
    let (screenshot_id, is_new) = db
        .insert_screenshot(&filepath_str, &filename, file_size, "snipping_tool")
        .await
        .map_err(|e| format!("Failed to insert screenshot: {}", e))?;

    tracing::info!(
        "Snip inserted into database with ID: {}, is_new: {}",
        screenshot_id,
        is_new
    );

    // Update notes if provided
    if let Some(notes_text) = notes {
        if !notes_text.trim().is_empty() {
            db.update_screenshot_notes(&screenshot_id, &notes_text)
                .await
                .map_err(|e| format!("Failed to update notes: {}", e))?;
            tracing::info!("Updated notes for screenshot: {}", screenshot_id);
        }
    }

    drop(db);

    // Emit event to main window only (not the snipping overlay which is already closed)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("screenshot-detected", screenshot_id.clone()) {
            tracing::warn!("Failed to emit screenshot-detected event: {}", e);
        }
    } else {
        tracing::debug!("Main window not found, skipping screenshot-detected event");
    }

    // Queue for processing if new
    if is_new {
        if let Err(e) = state
            .processor
            .queue_screenshot(screenshot_id.clone(), filepath_str.clone())
            .await
        {
            tracing::warn!("Failed to queue screenshot for processing: {}", e);
        } else {
            tracing::info!("Queued snip for AI processing: {}", screenshot_id);
        }
    }

    // Clean up the temp preview file
    let temp_dir = std::env::temp_dir();
    let temp_path = temp_dir.join("afterthought_snipping_preview.jpg");
    if temp_path.exists() {
        let _ = std::fs::remove_file(&temp_path);
    }

    Ok(filepath_str)
}

/// Internal helper to show the snipping overlay (called from shortcut)
pub async fn show_snipping_overlay_internal(
    app: AppHandle,
    app_state: &AppState,
) -> Result<(), String> {
    use tauri::{WebviewUrl, WebviewWindowBuilder};

    // Check if overlay is already being created/active
    {
        let mut active = app_state.snipping_overlay_active.lock().await;
        if *active {
            tracing::info!("Overlay already active, ignoring duplicate request");
            return Ok(());
        }
        *active = true;
    }

    tracing::info!("Showing snipping overlay");

    // Check if overlay already exists and close it first to ensure clean state
    if let Some(existing) = app.get_webview_window("snipping-overlay") {
        tracing::info!("Closing existing overlay");
        existing.close().map_err(|e| {
            // Reset active flag on error
            let state = app_state.clone();
            tauri::async_runtime::spawn(async move {
                *state.snipping_overlay_active.lock().await = false;
            });
            format!("Failed to close existing overlay: {}", e)
        })?;
        // No sleep needed - window close event handler will reset active flag
        // This allows rapid consecutive captures without delays
    }

    // Get cursor position and monitor info
    let cursor_pos = app
        .cursor_position()
        .map_err(|e| format!("Failed to get cursor position: {}", e))?;

    tracing::info!("Cursor position: x={}, y={}", cursor_pos.x, cursor_pos.y);

    // CAPTURE SCREEN FIRST (fast - ~150ms)
    let full_screen_dynamic = {
        let monitor = Monitor::from_point(cursor_pos.x as i32, cursor_pos.y as i32)
            .map_err(|e| format!("Failed to get monitor at cursor position: {}", e))?;

        let mon_x = monitor
            .x()
            .map_err(|e| format!("Failed to get monitor x: {}", e))?;
        let mon_y = monitor
            .y()
            .map_err(|e| format!("Failed to get monitor y: {}", e))?;
        let mon_width = monitor
            .width()
            .map_err(|e| format!("Failed to get monitor width: {}", e))?;
        let mon_height = monitor
            .height()
            .map_err(|e| format!("Failed to get monitor height: {}", e))?;

        // Get scale factor from monitor (xcap returns physical pixels)
        let scale_factor = monitor
            .scale_factor()
            .map_err(|e| format!("Failed to get scale factor: {}", e))?;

        tracing::info!(
            "Capturing screen: {}x{} at ({}, {}) [scale: {}]",
            mon_width,
            mon_height,
            mon_x,
            mon_y,
            scale_factor
        );

        let full_screen = monitor
            .capture_image()
            .map_err(|e| format!("Failed to capture screen: {}", e))?;

        (
            DynamicImage::ImageRgba8(full_screen),
            mon_x,
            mon_y,
            mon_width,
            mon_height,
            scale_factor,
        )
    };

    let (image, monitor_x, monitor_y, monitor_width, monitor_height, scale_factor) =
        full_screen_dynamic;

    // Store the capture in state
    let mut capture_lock = app_state.snipping_capture.lock().await;
    *capture_lock = Some(image.clone()); // Clone for state, original used for saving
    drop(capture_lock);

    // Save to temp file for preview (faster than base64 transfer)
    let temp_dir = std::env::temp_dir();
    let temp_path = temp_dir.join("afterthought_snipping_preview.jpg");

    // Save in background to not block showing the window
    let image_for_save = image;
    tauri::async_runtime::spawn(async move {
        if let Err(e) = image_for_save.save(&temp_path) {
            tracing::error!("Failed to save preview image: {}", e);
        } else {
            tracing::info!("Saved preview image to: {:?}", temp_path);
        }
    });

    tracing::info!("Screen captured - showing overlay");

    // Convert physical pixels to logical pixels for window sizing
    // Tauri expects logical pixels for inner_size
    let scale_f64 = scale_factor as f64;
    let logical_width = monitor_width as f64 / scale_f64;
    let logical_height = monitor_height as f64 / scale_f64;
    let logical_x = monitor_x as f64 / scale_f64;
    let logical_y = monitor_y as f64 / scale_f64;

    tracing::info!(
        "Window dimensions: physical {}x{} -> logical {}x{} (scale: {})",
        monitor_width,
        monitor_height,
        logical_width,
        logical_height,
        scale_factor
    );

    // NOW CREATE AND SHOW WINDOW
    let overlay = WebviewWindowBuilder::new(
        &app,
        "snipping-overlay",
        WebviewUrl::App("/snipping-overlay".into()),
    )
    .title("Select Region")
    .transparent(true)
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .visible(false) // Start invisible to avoid flash
    // Position and size the window using logical pixels
    .position(logical_x, logical_y)
    .inner_size(logical_width, logical_height)
    .build()
    .map_err(|e| format!("Failed to create overlay window: {}", e))?;

    tracing::info!(
        "Created overlay window at ({}, {}) with logical size {}x{}",
        logical_x,
        logical_y,
        logical_width,
        logical_height
    );

    // Set focus and show
    overlay.set_focus().map_err(|e| {
        // Reset active flag on error
        let state = app_state.clone();
        tauri::async_runtime::spawn(async move {
            *state.snipping_overlay_active.lock().await = false;
        });
        format!("Failed to set focus: {}", e)
    })?;

    overlay.show().map_err(|e| {
        // Reset active flag on error
        let state = app_state.clone();
        tauri::async_runtime::spawn(async move {
            *state.snipping_overlay_active.lock().await = false;
        });
        format!("Failed to show window: {}", e)
    })?;

    // Listen for window close event to reset the active flag
    let state_for_close = app_state.clone();
    overlay.on_window_event(move |event| {
        if let tauri::WindowEvent::Destroyed = event {
            let state = state_for_close.clone();
            tauri::async_runtime::spawn(async move {
                *state.snipping_overlay_active.lock().await = false;
                tracing::info!("Snipping overlay closed, reset active flag");
            });
        }
    });

    tracing::info!("Snipping overlay shown");

    Ok(())
}

/// Tauri command to show the snipping overlay
#[tauri::command]
pub async fn show_snipping_overlay(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    show_snipping_overlay_internal(app, &state).await
}

/// Internal helper function to register snipping shortcut (called from setup)
pub async fn register_snipping_shortcut_internal(
    app: AppHandle,
    app_state: &AppState,
) -> Result<(), String> {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

    // Get shortcut from settings
    let db = app_state.db.lock().await;
    let settings = db
        .get_settings()
        .await
        .map_err(|e| format!("Failed to get settings: {}", e))?;

    let shortcut_str = settings.snipping_shortcut;
    drop(db); // Release the lock

    tracing::info!("Registering snipping shortcut: {}", shortcut_str);

    let shortcut = shortcut_str
        .parse::<Shortcut>()
        .map_err(|e| format!("Invalid shortcut '{}': {}", shortcut_str, e))?;

    // Unregister if already registered
    if app.global_shortcut().is_registered(shortcut.clone()) {
        app.global_shortcut()
            .unregister(shortcut.clone())
            .map_err(|e| format!("Failed to unregister shortcut: {}", e))?;
    }

    // Clone state for the closure
    let state_clone = app_state.clone();

    // Register the shortcut
    app.global_shortcut()
        .on_shortcut(shortcut, move |app_handle, _shortcut, _event| {
            tracing::info!("Snipping shortcut triggered");

            // Trigger the overlay
            let app_clone = app_handle.clone();
            let state_clone_inner = state_clone.clone();
            tauri::async_runtime::spawn(async move {
                // We can't use the State wrapper here, so we call show_snipping_overlay_internal
                if let Err(e) = show_snipping_overlay_internal(app_clone, &state_clone_inner).await
                {
                    tracing::error!("Failed to show snipping overlay: {}", e);
                }
            });
        })
        .map_err(|e| format!("Failed to register shortcut: {}", e))?;

    tracing::info!(
        "Snipping shortcut registered successfully: {}",
        shortcut_str
    );

    Ok(())
}

/// Tauri command to register the snipping shortcut
#[tauri::command]
pub async fn register_snipping_shortcut(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    register_snipping_shortcut_internal(app, &state).await
}

/// Tauri command to get the preview file path (fast - file based)
#[tauri::command]
pub async fn get_snipping_preview_data(_state: State<'_, AppState>) -> Result<String, String> {
    // Return the path to the temp file
    let temp_dir = std::env::temp_dir();
    let temp_path = temp_dir.join("afterthought_snipping_preview.jpg");

    if temp_path.exists() {
        Ok(temp_path.to_string_lossy().to_string())
    } else {
        // If file doesn't exist yet (race condition), wait a bit
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        if temp_path.exists() {
            Ok(temp_path.to_string_lossy().to_string())
        } else {
            Err("Preview file not ready".to_string())
        }
    }
}

/// Tauri command to clear the snipping capture (when user cancels)
#[tauri::command]
pub async fn clear_snipping_capture(state: State<'_, AppState>) -> Result<(), String> {
    let mut capture_lock = state.snipping_capture.lock().await;
    *capture_lock = None;

    // Also clean up the temp preview file
    let temp_dir = std::env::temp_dir();
    let temp_path = temp_dir.join("afterthought_snipping_preview.jpg");
    if temp_path.exists() {
        let _ = std::fs::remove_file(&temp_path);
    }

    tracing::info!("Cleared snipping capture");
    Ok(())
}

/// Tauri command to unregister the snipping shortcut
#[tauri::command]
pub async fn unregister_snipping_shortcut(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

    // Get current shortcut from settings
    let db = state.db.lock().await;
    let settings = db
        .get_settings()
        .await
        .map_err(|e| format!("Failed to get settings: {}", e))?;

    let shortcut_str = settings.snipping_shortcut;
    drop(db);

    let shortcut = shortcut_str
        .parse::<Shortcut>()
        .map_err(|e| format!("Invalid shortcut: {}", e))?;

    if app.global_shortcut().is_registered(shortcut.clone()) {
        app.global_shortcut()
            .unregister(shortcut)
            .map_err(|e| format!("Failed to unregister shortcut: {}", e))?;
    }

    Ok(())
}

/// Tauri command to update the snipping shortcut
#[tauri::command]
pub async fn update_snipping_shortcut(
    app: AppHandle,
    state: State<'_, AppState>,
    new_shortcut: String,
) -> Result<(), String> {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

    tracing::info!("Updating snipping shortcut to: {}", new_shortcut);

    // Validate the new shortcut by parsing it
    let _shortcut = new_shortcut
        .parse::<Shortcut>()
        .map_err(|e| format!("Invalid shortcut '{}': {}", new_shortcut, e))?;

    // Unregister old shortcut
    let db = state.db.lock().await;
    let settings = db
        .get_settings()
        .await
        .map_err(|e| format!("Failed to get settings: {}", e))?;

    let old_shortcut_str = settings.snipping_shortcut;
    drop(db);

    if let Ok(old_shortcut) = old_shortcut_str.parse::<Shortcut>() {
        if app.global_shortcut().is_registered(old_shortcut.clone()) {
            let _ = app.global_shortcut().unregister(old_shortcut);
        }
    }

    // Update in database
    let db = state.db.lock().await;
    db.update_snipping_shortcut(&new_shortcut)
        .await
        .map_err(|e| format!("Failed to update shortcut in database: {}", e))?;
    drop(db);

    // Register new shortcut
    register_snipping_shortcut(app, state).await?;

    tracing::info!(
        "Successfully updated snipping shortcut to: {}",
        new_shortcut
    );

    Ok(())
}

/// Tauri command to update the snipping folder
#[tauri::command]
pub async fn update_snipping_folder(
    state: State<'_, AppState>,
    new_folder: Option<String>,
) -> Result<(), String> {
    tracing::info!("Updating snipping folder to: {:?}", new_folder);

    // Update in database
    let db = state.db.lock().await;
    db.update_snipping_folder(new_folder.clone())
        .await
        .map_err(|e| format!("Failed to update snipping folder in database: {}", e))?;
    drop(db);

    tracing::info!("Successfully updated snipping folder");

    Ok(())
}
