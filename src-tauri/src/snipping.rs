use crate::AppState;
use image::DynamicImage;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};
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

/// Tauri command to capture a region of the screen
#[tauri::command]
pub async fn capture_snip_region(
    _app: AppHandle,
    state: State<'_, AppState>,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
) -> Result<String, String> {
    tracing::info!("Capturing region: x={}, y={}, width={}, height={}", x, y, width, height);

    // Get the pre-captured full-screen image from state
    let mut capture_lock = state.snipping_capture.lock().await;
    let full_screen = capture_lock
        .take() // Take ownership and clear the state
        .ok_or("No pre-captured screen found")?;
    drop(capture_lock);

    tracing::info!("Using pre-captured full screen image");

    // Crop the region from the pre-captured image
    let img_width = full_screen.width();
    let img_height = full_screen.height();

    // Ensure coordinates are within bounds
    let x = x.max(0) as u32;
    let y = y.max(0) as u32;
    let width = width.min(img_width.saturating_sub(x));
    let height = height.min(img_height.saturating_sub(y));

    let image = full_screen.crop_imm(x, y, width, height);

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

    // Clean up the temp preview file
    let temp_dir = std::env::temp_dir();
    let temp_path = temp_dir.join("afterthought_snipping_preview.png");
    if temp_path.exists() {
        let _ = std::fs::remove_file(&temp_path);
    }

    Ok(filepath.to_string_lossy().to_string())
}

/// Internal helper to show the snipping overlay (called from shortcut)
pub async fn show_snipping_overlay_internal(app: AppHandle, app_state: &AppState) -> Result<(), String> {
    use tauri::{WebviewUrl, WebviewWindowBuilder};

    tracing::info!("Showing snipping overlay");

    // Check if overlay already exists and close it first to ensure clean state
    if let Some(existing) = app.get_webview_window("snipping-overlay") {
        tracing::info!("Closing existing overlay");
        existing.close().map_err(|e| format!("Failed to close existing overlay: {}", e))?;
        // Wait longer for window to fully close and be destroyed
        tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;

        // Verify it's actually closed
        if app.get_webview_window("snipping-overlay").is_some() {
            return Err("Failed to close existing overlay window".to_string());
        }
    }

    // CAPTURE THE FULL SCREEN FIRST, before showing the overlay
    tracing::info!("Capturing full screen before showing overlay");

    // Capture the screen and convert to DynamicImage immediately, then drop the monitor
    let full_screen_dynamic = {
        let monitors = Monitor::all().map_err(|e| format!("Failed to get monitors: {}", e))?;
        let monitor = monitors
            .into_iter()
            .next()
            .ok_or("No monitors found")?;

        let full_screen = monitor
            .capture_image()
            .map_err(|e| format!("Failed to capture full screen: {}", e))?;

        DynamicImage::ImageRgba8(full_screen)
        // monitor is dropped here, before the await
    };

    // Store the full-screen capture in state
    let mut capture_lock = app_state.snipping_capture.lock().await;
    *capture_lock = Some(full_screen_dynamic.clone());
    drop(capture_lock);

    tracing::info!("Full screen captured and stored");

    // Pre-save the image to temp file so it's ready when React loads
    let temp_dir = std::env::temp_dir();
    let temp_path = temp_dir.join("afterthought_snipping_preview.png");
    full_screen_dynamic
        .save(&temp_path)
        .map_err(|e| format!("Failed to pre-save preview: {}", e))?;

    tracing::info!("Preview image pre-saved to: {:?}", temp_path);

    // Now create and show the transparent fullscreen overlay
    let overlay = WebviewWindowBuilder::new(
        &app,
        "snipping-overlay",
        WebviewUrl::App("/snipping-overlay".into()),
    )
    .title("Select Region")
    .transparent(true)
    .decorations(false)
    .always_on_top(true)
    .fullscreen(true)
    .skip_taskbar(true)
    .resizable(false)
    .visible(false) // Start invisible to avoid flash
    .build()
    .map_err(|e| format!("Failed to create overlay window: {}", e))?;

    // Set focus and show
    overlay
        .set_focus()
        .map_err(|e| format!("Failed to set focus: {}", e))?;

    overlay
        .show()
        .map_err(|e| format!("Failed to show window: {}", e))?;

    Ok(())
}

/// Tauri command to show the snipping overlay
#[tauri::command]
pub async fn show_snipping_overlay(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    show_snipping_overlay_internal(app, &state).await
}

/// Internal helper function to register snipping shortcut (called from setup)
pub async fn register_snipping_shortcut_internal(app: AppHandle, app_state: &AppState) -> Result<(), String> {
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
                if let Err(e) = show_snipping_overlay_internal(app_clone, &state_clone_inner).await {
                    tracing::error!("Failed to show snipping overlay: {}", e);
                }
            });
        })
        .map_err(|e| format!("Failed to register shortcut: {}", e))?;

    tracing::info!("Snipping shortcut registered successfully: {}", shortcut_str);

    Ok(())
}

/// Tauri command to register the snipping shortcut
#[tauri::command]
pub async fn register_snipping_shortcut(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    register_snipping_shortcut_internal(app, &state).await
}

/// Tauri command to get the preview path for the snipping overlay background
#[tauri::command]
pub async fn get_snipping_preview_path(state: State<'_, AppState>) -> Result<String, String> {
    let capture_lock = state.snipping_capture.lock().await;

    if capture_lock.is_some() {
        // Image was already pre-saved in show_snipping_overlay_internal
        let temp_dir = std::env::temp_dir();
        let temp_path = temp_dir.join("afterthought_snipping_preview.png");

        // Verify the file exists
        if !temp_path.exists() {
            return Err("Preview file not found".to_string());
        }

        tracing::info!("Returning preview path: {:?}", temp_path);

        Ok(temp_path.to_string_lossy().to_string())
    } else {
        Err("No capture available".to_string())
    }
}

/// Tauri command to clear the snipping capture (when user cancels)
#[tauri::command]
pub async fn clear_snipping_capture(state: State<'_, AppState>) -> Result<(), String> {
    let mut capture_lock = state.snipping_capture.lock().await;
    *capture_lock = None;

    // Also clean up the temp preview file
    let temp_dir = std::env::temp_dir();
    let temp_path = temp_dir.join("afterthought_snipping_preview.png");
    if temp_path.exists() {
        let _ = std::fs::remove_file(&temp_path);
    }

    tracing::info!("Cleared snipping capture");
    Ok(())
}

/// Tauri command to unregister the snipping shortcut
#[tauri::command]
pub async fn unregister_snipping_shortcut(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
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

    tracing::info!("Successfully updated snipping shortcut to: {}", new_shortcut);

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
