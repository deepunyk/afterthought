use crate::AppState;
use base64::Engine;
use image::{codecs::jpeg::JpegEncoder, DynamicImage};
use std::io::Cursor;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager, State};
use xcap::Monitor;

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

    let state_clone = state.inner().clone();

    // Defer file I/O and processing so the overlay can close immediately.
    tauri::async_runtime::spawn(async move {
        tracing::info!("Background task started for capture processing");

        let full_screen = {
            let capture_lock = state_clone.snipping_capture.lock().await;
            match capture_lock.as_ref() {
                Some(img) => {
                    tracing::info!("Successfully retrieved pre-captured full screen image");
                    img.clone()
                }
                None => {
                    tracing::error!("No pre-captured screen available for snipping");
                    return;
                }
            }
        };

        let img_width = full_screen.width();
        let img_height = full_screen.height();

        let x_bounded = x.max(0) as u32;
        let y_bounded = y.max(0) as u32;
        let width_bounded = width.min(img_width.saturating_sub(x_bounded));
        let height_bounded = height.min(img_height.saturating_sub(y_bounded));

        let image = full_screen.crop_imm(x_bounded, y_bounded, width_bounded, height_bounded);

        let timestamp = chrono::Local::now().format("%Y%m%d_%H%M%S");
        let filename = format!("afterthought_snip_{}.png", timestamp);

        let db = state_clone.db.lock().await;
        let settings = match db.get_settings().await {
            Ok(s) => s,
            Err(e) => {
                tracing::error!("Failed to get settings for snipping capture: {}", e);
                return;
            }
        };

        let target_folder = if let Some(snipping_folder) = settings.snipping_folder {
            snipping_folder
        } else {
            let watched_folders: Vec<String> = match serde_json::from_str(&settings.watched_folders)
            {
                Ok(folders) => folders,
                Err(e) => {
                    tracing::error!(
                        "Failed to parse watched folders for snipping capture: {}",
                        e
                    );
                    return;
                }
            };

            match watched_folders.first() {
                Some(folder) => folder.clone(),
                None => {
                    tracing::error!("No watched folders configured for snipping capture");
                    return;
                }
            }
        };

        let watched_folder_path = PathBuf::from(target_folder.as_str());
        tracing::info!("Using target folder: {}", target_folder);

        if !watched_folder_path.exists() {
            if let Err(e) = std::fs::create_dir_all(&watched_folder_path) {
                tracing::error!("Failed to create watched folder: {}", e);
                return;
            }
        }

        let filepath = watched_folder_path.join(&filename);
        let filepath_str = filepath.to_string_lossy().to_string();

        // CRITICAL: Add to dismissed set BEFORE saving file to prevent race with watcher
        state_clone
            .dismissed_screenshots
            .lock()
            .await
            .insert(filepath_str.clone());

        if let Err(e) = image.save(&filepath) {
            tracing::error!("Failed to save screenshot: {}", e);
            let mut dismissed = state_clone.dismissed_screenshots.lock().await;
            dismissed.remove(&filepath_str);
            return;
        }

        tracing::info!("Screenshot saved to: {:?}", filepath);

        let (screenshot_id, is_new) = match db
            .insert_screenshot(&filepath_str, &filename, "manual")
            .await
        {
            Ok(result) => result,
            Err(e) => {
                tracing::error!(
                    "Failed to insert snipping screenshot {:?} into database: {}",
                    filepath,
                    e
                );
                let mut dismissed = state_clone.dismissed_screenshots.lock().await;
                dismissed.remove(&filepath_str);
                return;
            }
        };

        tracing::info!(
            "Snip inserted into database with ID: {}, is_new: {}",
            screenshot_id,
            is_new
        );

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

        let needs_processing = is_new
            || matches!(
                db.get_screenshot_status(&screenshot_id).await,
                Ok(Some(status)) if status == "pending_ai"
            );

        drop(db);

        // Emit app-wide so the main UI can refresh even if focus changed while
        // the snipping overlay was open.
        if let Err(e) = app.emit("screenshot-detected", screenshot_id.clone()) {
            tracing::warn!("Failed to emit screenshot-detected event: {}", e);
        }

        // Queue new snips and existing screenshots that are still pending analysis.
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
    });

    // Return immediately - let the background task handle everything
    Ok("Processing in background".to_string())
}

/// Internal helper to show the snipping overlay (called from shortcut)
pub async fn show_snipping_overlay_internal(
    app: AppHandle,
    app_state: &AppState,
) -> Result<(), String> {
    use tauri::{WebviewUrl, WebviewWindowBuilder};

    {
        let mut active = app_state.snipping_overlay_active.lock().await;
        if *active {
            tracing::info!("Overlay already active, ignoring duplicate request");
            return Ok(());
        }
        *active = true;
    }

    tracing::info!("Showing snipping overlay");

    if let Some(existing) = app.get_webview_window("snipping-overlay") {
        tracing::info!("Closing existing overlay");
        existing.close().map_err(|e| {
            let state = app_state.clone();
            tauri::async_runtime::spawn(async move {
                *state.snipping_overlay_active.lock().await = false;
            });
            format!("Failed to close existing overlay: {}", e)
        })?;
        // No sleep needed - window close event handler will reset active flag
        // This allows rapid consecutive captures without delays
    }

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

    let mut capture_lock = app_state.snipping_capture.lock().await;
    *capture_lock = Some(image.clone()); // Clone for state, original used for saving
    drop(capture_lock);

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

    overlay.set_focus().map_err(|e| {
        let state = app_state.clone();
        tauri::async_runtime::spawn(async move {
            *state.snipping_overlay_active.lock().await = false;
        });
        format!("Failed to set focus: {}", e)
    })?;

    overlay.show().map_err(|e| {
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

/// Register the configured snipping shortcut.
pub async fn register_snipping_shortcut_internal(
    app: AppHandle,
    app_state: &AppState,
) -> Result<(), String> {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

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

    if app.global_shortcut().is_registered(shortcut) {
        app.global_shortcut()
            .unregister(shortcut)
            .map_err(|e| format!("Failed to unregister shortcut: {}", e))?;
    }

    let state_clone = app_state.clone();

    app.global_shortcut()
        .on_shortcut(shortcut, move |app_handle, _shortcut, _event| {
            tracing::info!("Snipping shortcut triggered");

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

/// Tauri command to get the preview file path (fast - file based)
#[tauri::command]
pub async fn get_snipping_preview_data(state: State<'_, AppState>) -> Result<String, String> {
    let capture_lock = state.snipping_capture.lock().await;
    let image = capture_lock
        .as_ref()
        .ok_or_else(|| "No snipping preview available".to_string())?;

    let mut bytes = Cursor::new(Vec::new());
    let mut encoder = JpegEncoder::new_with_quality(&mut bytes, 85);
    encoder
        .encode_image(image)
        .map_err(|e| format!("Failed to encode preview image: {}", e))?;

    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes.into_inner());
    Ok(format!("data:image/jpeg;base64,{}", encoded))
}

/// Tauri command to clear the snipping capture (when user cancels)
#[tauri::command]
pub async fn clear_snipping_capture(state: State<'_, AppState>) -> Result<(), String> {
    let mut capture_lock = state.snipping_capture.lock().await;
    *capture_lock = None;

    tracing::info!("Cleared snipping capture");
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

    new_shortcut
        .parse::<Shortcut>()
        .map_err(|e| format!("Invalid shortcut '{}': {}", new_shortcut, e))?;

    let db = state.db.lock().await;
    let settings = db
        .get_settings()
        .await
        .map_err(|e| format!("Failed to get settings: {}", e))?;

    let old_shortcut_str = settings.snipping_shortcut;
    drop(db);

    if let Ok(old_shortcut) = old_shortcut_str.parse::<Shortcut>() {
        if app.global_shortcut().is_registered(old_shortcut) {
            app.global_shortcut()
                .unregister(old_shortcut)
                .map_err(|error| {
                    format!(
                        "Failed to unregister previous shortcut '{}': {}",
                        old_shortcut_str, error
                    )
                })?;
        }
    }

    let db = state.db.lock().await;
    db.update_snipping_shortcut(&new_shortcut)
        .await
        .map_err(|e| format!("Failed to update shortcut in database: {}", e))?;
    drop(db);

    register_snipping_shortcut_internal(app, &state).await?;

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

    let db = state.db.lock().await;
    db.update_snipping_folder(new_folder)
        .await
        .map_err(|e| format!("Failed to update snipping folder in database: {}", e))?;
    drop(db);

    tracing::info!("Successfully updated snipping folder");

    Ok(())
}
