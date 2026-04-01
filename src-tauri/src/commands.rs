use crate::ai::{AIClient, AnalysisResult};
use crate::db::{CustomCategory, Screenshot, Settings, Task};
use crate::AppState;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{Emitter, Manager, State, WebviewWindow};
use tauri_plugin_autostart::ManagerExt as AutostartManagerExt;

const DESKTOP_NOTIFICATION_CLICKED_EVENT: &str = "desktop-notification-clicked";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopNotificationPayload {
    pub kind: String,
    pub screenshot_id: Option<String>,
    pub task_id: Option<String>,
}

pub(crate) fn focus_main_window(app: &tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;

    focus_window(&window)
}

pub(crate) fn sync_launch_on_login_registration(
    app: &tauri::AppHandle,
    enabled: bool,
) -> Result<bool, String> {
    let autolaunch = app.autolaunch();
    let currently_enabled = autolaunch
        .is_enabled()
        .map_err(|e| format!("Failed to get current launch-on-login status: {}", e))?;

    if cfg!(debug_assertions) {
        if currently_enabled {
            autolaunch
                .disable()
                .map_err(|e| format!("Failed to disable launch on login: {}", e))?;
        }

        return Ok(false);
    }

    if enabled {
        if currently_enabled {
            // Refresh the OS registration so stale dev-build shortcuts are replaced
            // with the currently installed packaged executable.
            autolaunch
                .disable()
                .map_err(|e| format!("Failed to refresh launch on login: {}", e))?;
        }

        autolaunch
            .enable()
            .map_err(|e| format!("Failed to enable launch on login: {}", e))?;
    } else if currently_enabled {
        autolaunch
            .disable()
            .map_err(|e| format!("Failed to disable launch on login: {}", e))?;
    }

    autolaunch
        .is_enabled()
        .map_err(|e| format!("Failed to verify launch-on-login status: {}", e))
}

fn focus_window(window: &WebviewWindow) -> Result<(), String> {
    let _ = window.show();
    let _ = window.unminimize();

    #[cfg(target_os = "windows")]
    {
        focus_window_windows(window)?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        window
            .set_focus()
            .map_err(|e| format!("Failed to focus window: {}", e))?;
        let _ = window.set_always_on_top(true);
        let _ = window.set_always_on_top(false);
    }

    Ok(())
}

fn emit_desktop_notification_click(
    app: &tauri::AppHandle,
    payload: &DesktopNotificationPayload,
) -> Result<(), String> {
    focus_main_window(app)?;

    let main_window = app
        .get_webview_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;

    main_window
        .emit(DESKTOP_NOTIFICATION_CLICKED_EVENT, payload)
        .map_err(|e| format!("Failed to emit desktop notification click event: {}", e))?;

    Ok(())
}

#[cfg(target_os = "windows")]
fn get_windows_toast_app_id(app: &tauri::AppHandle) -> Result<String, String> {
    use std::path::MAIN_SEPARATOR as SEP;
    use tauri_winrt_notification::Toast;

    let exe = tauri::utils::platform::current_exe()
        .map_err(|e| format!("Failed to get current executable path: {}", e))?;
    let exe_dir = exe
        .parent()
        .ok_or_else(|| "Failed to get current executable directory".to_string())?;
    let current_dir = exe_dir.display().to_string();

    if current_dir.ends_with(format!("{SEP}target{SEP}debug").as_str())
        || current_dir.ends_with(format!("{SEP}target{SEP}release").as_str())
    {
        Ok(Toast::POWERSHELL_APP_ID.to_string())
    } else {
        Ok(app.config().identifier.clone())
    }
}

#[cfg(target_os = "windows")]
fn send_desktop_notification_internal(
    app: &tauri::AppHandle,
    title: &str,
    body: &str,
    payload: DesktopNotificationPayload,
) -> Result<(), String> {
    use tauri_winrt_notification::{Duration, Sound, Toast};

    let app_id = get_windows_toast_app_id(app)?;
    let app_handle = app.clone();
    let callback_payload = payload.clone();

    Toast::new(&app_id)
        .title(title)
        .text1(body)
        .sound(Some(Sound::Default))
        .duration(Duration::Short)
        .on_activated(move |_| {
            if let Err(error) = emit_desktop_notification_click(&app_handle, &callback_payload) {
                tracing::error!(
                    "Failed to handle desktop notification activation: {}",
                    error
                );
            }
            Ok(())
        })
        .show()
        .map_err(|e| format!("Failed to show desktop notification: {}", e))?;

    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn send_desktop_notification_internal(
    app: &tauri::AppHandle,
    title: &str,
    body: &str,
    _payload: DesktopNotificationPayload,
) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;

    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| format!("Failed to show desktop notification: {}", e))?;

    Ok(())
}

#[tauri::command]
pub async fn send_desktop_notification(
    app: tauri::AppHandle,
    title: String,
    body: String,
    payload: DesktopNotificationPayload,
) -> Result<(), String> {
    send_desktop_notification_internal(&app, &title, &body, payload)
}

#[cfg(target_os = "windows")]
fn focus_window_windows(window: &WebviewWindow) -> Result<(), String> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
    use windows::Win32::UI::Input::KeyboardAndMouse::{SetActiveWindow, SetFocus};
    use windows::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, GetForegroundWindow, GetWindowThreadProcessId, IsIconic,
        SetForegroundWindow, ShowWindow, SW_RESTORE, SW_SHOW,
    };

    let tauri_hwnd = window
        .hwnd()
        .map_err(|e| format!("Failed to get native window handle: {}", e))?;
    let hwnd = HWND(tauri_hwnd.0);

    unsafe {
        if IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_RESTORE);
        } else {
            let _ = ShowWindow(hwnd, SW_SHOW);
        }

        let foreground_window = GetForegroundWindow();
        let current_thread_id = GetCurrentThreadId();
        let foreground_thread_id = if foreground_window.0.is_null() {
            0
        } else {
            GetWindowThreadProcessId(foreground_window, None)
        };

        if foreground_thread_id != 0 && foreground_thread_id != current_thread_id {
            let _ = AttachThreadInput(foreground_thread_id, current_thread_id, true);
            let _ = SetForegroundWindow(hwnd);
            let _ = BringWindowToTop(hwnd);
            let _ = SetActiveWindow(hwnd);
            let _ = SetFocus(Some(hwnd));
            let _ = AttachThreadInput(foreground_thread_id, current_thread_id, false);
        } else {
            let _ = SetForegroundWindow(hwnd);
            let _ = BringWindowToTop(hwnd);
            let _ = SetActiveWindow(hwnd);
            let _ = SetFocus(Some(hwnd));
        }
    }

    window
        .set_focus()
        .map_err(|e| format!("Failed to focus window: {}", e))?;

    Ok(())
}

#[tauri::command]
pub async fn get_settings(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<Settings, String> {
    let db = state.db.lock().await;
    let mut settings = db
        .get_settings()
        .await
        .map_err(|e| format!("Failed to get settings: {}", e))?;

    let actual_launch_on_login = app
        .autolaunch()
        .is_enabled()
        .map_err(|e| format!("Failed to get launch-on-login status: {}", e))?;

    if settings.launch_on_login != actual_launch_on_login {
        db.update_launch_on_login(actual_launch_on_login)
            .await
            .map_err(|e| format!("Failed to sync launch-on-login setting: {}", e))?;
        settings.launch_on_login = actual_launch_on_login;
    }

    Ok(settings)
}

#[tauri::command]
pub async fn update_settings(
    state: State<'_, AppState>,
    api_key: Option<String>,
    openai_model: Option<String>,
    watched_folders: Option<String>,
    user_identifiers: Option<String>,
) -> Result<(), String> {
    let db = state.db.lock().await;
    db.update_settings(api_key, openai_model, watched_folders, user_identifiers)
        .await
        .map_err(|e| format!("Failed to update settings: {}", e))
}

#[tauri::command]
pub async fn set_launch_on_login(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<bool, String> {
    if cfg!(debug_assertions) && enabled {
        let db = state.db.lock().await;
        db.update_launch_on_login(false)
            .await
            .map_err(|e| format!("Failed to persist launch-on-login setting: {}", e))?;

        let _ = sync_launch_on_login_registration(&app, false);

        return Err(
            "Launch on login can only be enabled from an installed Afterthought build. \
The dev build registers a temporary localhost window that will fail the next time you sign in."
                .to_string(),
        );
    }

    let actual_enabled = sync_launch_on_login_registration(&app, enabled)?;

    let db = state.db.lock().await;
    db.update_launch_on_login(actual_enabled)
        .await
        .map_err(|e| format!("Failed to persist launch-on-login setting: {}", e))?;

    Ok(actual_enabled)
}

#[tauri::command]
pub async fn get_screenshots(
    state: State<'_, AppState>,
    limit: Option<i64>,
    offset: Option<i64>,
) -> Result<Vec<Screenshot>, String> {
    let limit = limit.unwrap_or(50);
    let offset = offset.unwrap_or(0);

    let db = state.db.lock().await;
    db.get_screenshots(limit, offset)
        .await
        .map_err(|e| format!("Failed to get screenshots: {}", e))
}

#[tauri::command]
pub async fn start_watching() -> Result<String, String> {
    // File watcher is already started in setup, this is just a status check
    Ok("File watcher is running".to_string())
}

#[tauri::command]
pub async fn process_screenshot(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    screenshot_id: String,
) -> Result<AnalysisResult, String> {
    let db = state.db.lock().await;

    // Get screenshot from database
    let screenshots = db
        .get_screenshots(1000, 0)
        .await
        .map_err(|e| format!("Failed to get screenshots: {}", e))?;

    let screenshot = screenshots
        .iter()
        .find(|s| s.id == screenshot_id)
        .ok_or_else(|| "Screenshot not found".to_string())?;

    // Get API key from settings
    let settings = db
        .get_settings()
        .await
        .map_err(|e| format!("Failed to get settings: {}", e))?;

    let api_key = settings
        .openai_api_key
        .ok_or_else(|| "OpenAI API key not configured".to_string())?;

    // Get custom categories
    let custom_categories = db
        .get_custom_categories()
        .await
        .map_err(|e| format!("Failed to get custom categories: {}", e))?;

    // Get task-creating categories
    let task_creating_categories = db
        .get_task_creating_categories()
        .await
        .map_err(|e| format!("Failed to get task creating categories: {}", e))?;

    // Convert to format needed by AI client
    let categories: Vec<(String, String, bool)> = custom_categories
        .iter()
        .map(|c| (c.name.clone(), c.prompt.clone(), c.creates_tasks))
        .collect();

    // Get user notes for this screenshot (if any)
    let user_notes = db.get_screenshot_notes(&screenshot_id).await.ok().flatten();

    // Create AI client with configured model
    let ai_client = AIClient::new(api_key, Some(settings.openai_model.clone()))
        .map_err(|e| format!("Failed to create AI client: {}", e))?;

    // Analyze screenshot with user notes
    let image_path = PathBuf::from(&screenshot.file_path);
    let result = ai_client
        .analyze_screenshot(
            &image_path,
            &categories,
            user_notes.as_deref(),
            settings.user_identifiers.as_deref(),
        )
        .await
        .map_err(|e| format!("Failed to analyze screenshot: {}", e))?;

    // Update screenshot with AI results
    db.update_screenshot_ai_results(
        &screenshot_id,
        &result.extracted_text,
        &result.category,
        result.title.as_deref(),
    )
    .await
    .map_err(|e| format!("Failed to update screenshot: {}", e))?;

    // Insert tasks only if the category creates tasks
    let should_create_tasks = task_creating_categories.contains(&result.category);

    if should_create_tasks {
        if result.tasks.is_empty() {
            tracing::info!("No tasks extracted, creating default task for screenshot");
            db.insert_task(
                Some(&screenshot_id),
                &format!(
                    "Review screenshot: {}",
                    screenshot_id.chars().take(8).collect::<String>()
                ),
                Some(&result.extracted_text),
                Some(&result.category),
                Some(0.5),
            )
            .await
            .map_err(|e| format!("Failed to insert default task: {}", e))?;
        } else {
            for task in &result.tasks {
                db.insert_task_with_reminder(
                    Some(&screenshot_id),
                    &task.title,
                    task.description.as_deref(),
                    Some(&result.category),
                    Some(task.confidence),
                    task.reminder_at.as_deref(),
                )
                .await
                .map_err(|e| format!("Failed to insert task: {}", e))?;
            }
        }
    } else {
        tracing::info!(
            "Category '{}' does not create tasks, skipping task creation",
            result.category
        );
    }

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("screenshot-processed", &screenshot_id) {
            tracing::warn!("Failed to emit screenshot-processed event: {}", e);
        }
    }

    Ok(result)
}

#[tauri::command]
pub async fn get_tasks(
    state: State<'_, AppState>,
    status: Option<String>,
    limit: Option<i64>,
    offset: Option<i64>,
) -> Result<Vec<Task>, String> {
    let limit = limit.unwrap_or(50);
    let offset = offset.unwrap_or(0);

    let db = state.db.lock().await;
    db.get_tasks(status.as_deref(), limit, offset)
        .await
        .map_err(|e| format!("Failed to get tasks: {}", e))
}

#[tauri::command]
pub async fn update_task_status(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    task_id: String,
    status: String,
) -> Result<(), String> {
    let db = state.db.lock().await;
    db.update_task_status(&task_id, &status)
        .await
        .map_err(|e| format!("Failed to update task: {}", e))?;

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("task-updated", &task_id) {
            tracing::warn!("Failed to emit task-updated event: {}", e);
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn validate_api_key(api_key: String) -> Result<bool, String> {
    Ok(AIClient::validate_api_key(&api_key))
}

#[tauri::command]
pub async fn test_api_key(api_key: String) -> Result<bool, String> {
    AIClient::validate_api_key_with_call(&api_key)
        .await
        .map_err(|e| format!("Failed to validate API key: {}", e))
}

#[tauri::command]
pub async fn get_watched_folder() -> Result<String, String> {
    // Get the default screenshot path (cross-platform)
    let mut paths = Vec::new();

    #[cfg(target_os = "windows")]
    {
        // Check OneDrive Pictures folder (Windows)
        if let Ok(user_profile) = std::env::var("USERPROFILE") {
            let onedrive_screenshots = PathBuf::from(&user_profile)
                .join("OneDrive")
                .join("Pictures")
                .join("Screenshots");
            if onedrive_screenshots.exists() {
                paths.push(format!("OneDrive: {}", onedrive_screenshots.display()));
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        // Check Desktop folder (macOS default for screenshots)
        if let Some(home) = dirs::home_dir() {
            let desktop = home.join("Desktop");
            if desktop.exists() {
                paths.push(format!("Desktop: {}", desktop.display()));
            }
        }
    }

    // Check standard Pictures folder (all platforms)
    if let Some(pictures) = dirs::picture_dir() {
        let screenshots = pictures.join("Screenshots");
        if screenshots.exists() {
            paths.push(format!("Pictures: {}", screenshots.display()));
        }
    }

    if paths.is_empty() {
        Ok("No screenshot folders found".to_string())
    } else {
        Ok(paths.join("\n"))
    }
}

#[tauri::command]
pub async fn get_default_watched_folder() -> Result<Option<String>, String> {
    // Get the default screenshot path (cross-platform, same logic as watcher)

    #[cfg(target_os = "macos")]
    {
        // On macOS, check Desktop first (default screenshot location)
        if let Some(home) = dirs::home_dir() {
            let desktop = home.join("Desktop");
            if desktop.exists() {
                return Ok(Some(desktop.to_string_lossy().to_string()));
            }
        }

        // Fallback to Pictures/Screenshots
        if let Some(pictures) = dirs::picture_dir() {
            let screenshots = pictures.join("Screenshots");
            if screenshots.exists() {
                return Ok(Some(screenshots.to_string_lossy().to_string()));
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        // Check OneDrive Pictures folder first (Windows)
        if let Ok(user_profile) = std::env::var("USERPROFILE") {
            let onedrive_screenshots = PathBuf::from(&user_profile)
                .join("OneDrive")
                .join("Pictures")
                .join("Screenshots");
            if onedrive_screenshots.exists() {
                return Ok(Some(onedrive_screenshots.to_string_lossy().to_string()));
            }
        }

        // Fall back to standard Pictures folder
        if let Some(pictures) = dirs::picture_dir() {
            let screenshots = pictures.join("Screenshots");
            if screenshots.exists() {
                return Ok(Some(screenshots.to_string_lossy().to_string()));
            }
        }
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        // Linux or other platforms
        if let Some(pictures) = dirs::picture_dir() {
            let screenshots = pictures.join("Screenshots");
            if screenshots.exists() {
                return Ok(Some(screenshots.to_string_lossy().to_string()));
            }
        }
    }

    Ok(None)
}

#[tauri::command]
pub async fn scan_for_screenshots(state: State<'_, AppState>) -> Result<usize, String> {
    use std::fs;

    // Get watched folders from settings (uses same logic as watcher)
    let paths_to_scan = crate::watcher::get_watched_folders(&state).await;

    let mut count = 0;
    let db = state.db.lock().await;

    for scan_path in paths_to_scan {
        if let Ok(entries) = fs::read_dir(&scan_path) {
            for entry in entries.flatten() {
                let path = entry.path();

                // Check if it's a screenshot file
                if path.is_file() {
                    if let Some(ext) = path.extension() {
                        let ext_str = ext.to_string_lossy().to_lowercase();
                        if matches!(
                            ext_str.as_str(),
                            "png" | "jpg" | "jpeg" | "bmp" | "gif" | "webp"
                        ) {
                            // Check if already in database
                            let path_str = path.to_string_lossy().to_string();
                            let filename = path
                                .file_name()
                                .and_then(|n| n.to_str())
                                .unwrap_or("unknown")
                                .to_string();

                            // Get file size and modified time
                            let file_size = fs::metadata(&path).ok().map(|m| m.len() as i64);

                            // Try to insert with source="manual" (will fail if already exists due to UNIQUE constraint)
                            if db
                                .insert_screenshot(&path_str, &filename, file_size, "manual")
                                .await
                                .is_ok()
                            {
                                count += 1;
                            }
                        }
                    }
                }
            }
        }
    }

    Ok(count)
}

#[tauri::command]
pub async fn delete_screenshot(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    screenshot_id: String,
) -> Result<(), String> {
    let db = state.db.lock().await;
    db.delete_screenshot(&screenshot_id)
        .await
        .map_err(|e| format!("Failed to delete screenshot: {}", e))?;

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("screenshot-deleted", &screenshot_id) {
            tracing::warn!("Failed to emit screenshot-deleted event: {}", e);
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn delete_screenshots(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    screenshot_ids: Vec<String>,
) -> Result<usize, String> {
    let db = state.db.lock().await;
    let count = db
        .delete_screenshots(&screenshot_ids)
        .await
        .map_err(|e| format!("Failed to delete screenshots: {}", e))?;

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("screenshots-deleted", count) {
            tracing::warn!("Failed to emit screenshots-deleted event: {}", e);
        }
    }

    Ok(count)
}

#[tauri::command]
pub async fn delete_task(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    task_id: String,
) -> Result<(), String> {
    let db = state.db.lock().await;
    db.delete_task(&task_id)
        .await
        .map_err(|e| format!("Failed to delete task: {}", e))?;

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("task-deleted", &task_id) {
            tracing::warn!("Failed to emit task-deleted event: {}", e);
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn delete_tasks(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    task_ids: Vec<String>,
) -> Result<usize, String> {
    let db = state.db.lock().await;
    let count = db
        .delete_tasks(&task_ids)
        .await
        .map_err(|e| format!("Failed to delete tasks: {}", e))?;

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("tasks-deleted", count) {
            tracing::warn!("Failed to emit tasks-deleted event: {}", e);
        }
    }

    Ok(count)
}

// Custom Category commands
#[tauri::command]
pub async fn get_custom_categories(
    state: State<'_, AppState>,
) -> Result<Vec<CustomCategory>, String> {
    let db = state.db.lock().await;
    db.get_custom_categories()
        .await
        .map_err(|e| format!("Failed to get custom categories: {}", e))
}

#[tauri::command]
pub async fn add_custom_category(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    name: String,
    prompt: String,
    creates_tasks: bool,
    color: String,
) -> Result<i64, String> {
    let db = state.db.lock().await;
    let id = db
        .add_custom_category(&name, &prompt, creates_tasks, &color)
        .await
        .map_err(|e| format!("Failed to add custom category: {}", e))?;

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("categories-updated", ()) {
            tracing::warn!("Failed to emit categories-updated event: {}", e);
        }
    }

    Ok(id)
}

#[tauri::command]
pub async fn update_custom_category(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    id: i64,
    name: String,
    prompt: String,
    creates_tasks: bool,
    color: String,
) -> Result<(), String> {
    let db = state.db.lock().await;
    db.update_custom_category(id, &name, &prompt, creates_tasks, &color)
        .await
        .map_err(|e| format!("Failed to update custom category: {}", e))?;

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("categories-updated", ()) {
            tracing::warn!("Failed to emit categories-updated event: {}", e);
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn delete_custom_category(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    id: i64,
) -> Result<(), String> {
    let db = state.db.lock().await;
    db.delete_custom_category(id)
        .await
        .map_err(|e| format!("Failed to delete custom category: {}", e))?;

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("categories-updated", ()) {
            tracing::warn!("Failed to emit categories-updated event: {}", e);
        }
    }

    Ok(())
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn create_task(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    screenshot_id: Option<String>,
    title: String,
    description: Option<String>,
    category: Option<String>,
    due_date: Option<String>,
    priority: i64,
    reminder_at: Option<String>,
) -> Result<String, String> {
    let db = state.db.lock().await;
    let task_id = db
        .create_task_with_reminder(
            screenshot_id.as_deref(),
            &title,
            description.as_deref(),
            category.as_deref(),
            due_date.as_deref(),
            priority,
            reminder_at.as_deref(),
        )
        .await
        .map_err(|e| format!("Failed to create task: {}", e))?;

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("task-created", &task_id) {
            tracing::warn!("Failed to emit task-created event: {}", e);
        }
    }

    Ok(task_id)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn update_task(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    task_id: String,
    title: Option<String>,
    description: Option<String>,
    category: Option<String>,
    due_date: Option<Option<String>>,
    priority: Option<i64>,
    status: Option<String>,
    reminder_at: Option<Option<String>>,
) -> Result<(), String> {
    tracing::info!(
        "update_task called: task_id={}, reminder_at={:?}",
        task_id,
        reminder_at
    );

    let db = state.db.lock().await;
    db.update_task_with_reminder(
        &task_id,
        title.as_deref(),
        description.as_deref(),
        category.as_deref(),
        due_date.as_ref().map(|d| d.as_deref()),
        priority,
        status.as_deref(),
        reminder_at.as_ref().map(|r| r.as_deref()),
    )
    .await
    .map_err(|e| format!("Failed to update task: {}", e))?;

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("task-updated", &task_id) {
            tracing::warn!("Failed to emit task-updated event: {}", e);
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn update_screenshot_notes(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    screenshot_id: String,
    notes: String,
) -> Result<(), String> {
    let db = state.db.lock().await;
    db.update_screenshot_notes(&screenshot_id, &notes)
        .await
        .map_err(|e| format!("Failed to update screenshot notes: {}", e))?;

    // Regenerate embedding to include the new notes
    // Get all searchable text including the new notes
    let searchable_text = db
        .get_screenshot_searchable_text(&screenshot_id)
        .await
        .map_err(|e| format!("Failed to get searchable text: {}", e))?;

    // Get API key from settings
    let settings = db
        .get_settings()
        .await
        .map_err(|e| format!("Failed to get settings: {}", e))?;

    if let Some(api_key) = settings.openai_api_key {
        if !searchable_text.is_empty() {
            // Create AI client and regenerate embedding
            match AIClient::new(api_key, Some(settings.openai_model.clone())) {
                Ok(ai_client) => match ai_client.generate_embedding(&searchable_text).await {
                    Ok(embedding) => {
                        if let Err(e) = db
                            .store_embedding(&screenshot_id, &embedding, "text-embedding-3-small")
                            .await
                        {
                            tracing::warn!(
                                "Failed to update embedding for screenshot {}: {}",
                                screenshot_id,
                                e
                            );
                        } else {
                            tracing::info!(
                                "✨ Updated embedding for screenshot {} with new notes",
                                screenshot_id
                            );
                        }
                    }
                    Err(e) => {
                        tracing::warn!("Failed to generate embedding for updated notes: {}", e);
                    }
                },
                Err(e) => {
                    tracing::warn!("Failed to create AI client: {}", e);
                }
            }
        }
    }

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("screenshot-notes-updated", &screenshot_id) {
            tracing::warn!("Failed to emit screenshot-notes-updated event: {}", e);
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn get_screenshot_notes(
    state: State<'_, AppState>,
    screenshot_id: String,
) -> Result<Option<String>, String> {
    let db = state.db.lock().await;
    db.get_screenshot_notes(&screenshot_id)
        .await
        .map_err(|e| format!("Failed to get screenshot notes: {}", e))
}

#[tauri::command]
pub async fn update_screenshot_title(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    screenshot_id: String,
    title: String,
) -> Result<(), String> {
    let db = state.db.lock().await;

    db.update_screenshot_title(&screenshot_id, &title)
        .await
        .map_err(|e| format!("Failed to update screenshot title: {}", e))?;

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("screenshot-updated", &screenshot_id) {
            tracing::warn!("Failed to emit screenshot-updated event: {}", e);
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn update_screenshot_category(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    screenshot_id: String,
    category: String,
) -> Result<(), String> {
    let db = state.db.lock().await;

    // Get the screenshot to check its current state
    let screenshot = db
        .get_screenshot_by_id(&screenshot_id)
        .await
        .map_err(|e| format!("Failed to get screenshot: {}", e))?
        .ok_or_else(|| "Screenshot not found".to_string())?;

    // Update the category
    db.update_screenshot_category(&screenshot_id, &category)
        .await
        .map_err(|e| format!("Failed to update screenshot category: {}", e))?;

    // Check if the new category creates tasks
    let task_creating_categories = db
        .get_task_creating_categories()
        .await
        .map_err(|e| format!("Failed to get task creating categories: {}", e))?;

    let should_create_tasks = task_creating_categories.contains(&category);

    if should_create_tasks {
        // Check if there are already tasks for this screenshot
        let existing_tasks = db
            .get_tasks(None, 10000, 0)
            .await
            .map_err(|e| format!("Failed to get tasks: {}", e))?;

        let screenshot_has_tasks = existing_tasks
            .iter()
            .any(|t| t.screenshot_id.as_deref() == Some(screenshot_id.as_str()));

        // Only create tasks if the screenshot doesn't have any tasks yet
        if !screenshot_has_tasks {
            tracing::info!(
                "Re-analyzing screenshot with AI for category '{}' to create proper tasks",
                category
            );

            // Get API key from settings
            let settings = db
                .get_settings()
                .await
                .map_err(|e| format!("Failed to get settings: {}", e))?;

            let api_key = settings
                .openai_api_key
                .ok_or_else(|| "OpenAI API key not configured".to_string())?;

            let openai_model = settings.openai_model.clone();

            // Get all custom categories for AI analysis
            let custom_categories = db
                .get_custom_categories()
                .await
                .map_err(|e| format!("Failed to get custom categories: {}", e))?;

            // Convert to format needed by AI client
            let categories: Vec<(String, String, bool)> = custom_categories
                .iter()
                .map(|c| (c.name.clone(), c.prompt.clone(), c.creates_tasks))
                .collect();

            // Get user notes for this screenshot (if any)
            let user_notes = db.get_screenshot_notes(&screenshot_id).await.ok().flatten();

            drop(db); // Release lock before AI call

            // Create AI client and re-analyze the screenshot
            let ai_client = AIClient::new(api_key, Some(openai_model))
                .map_err(|e| format!("Failed to create AI client: {}", e))?;

            let image_path = PathBuf::from(&screenshot.file_path);
            let result = ai_client
                .analyze_screenshot(
                    &image_path,
                    &categories,
                    user_notes.as_deref(),
                    settings.user_identifiers.as_deref(),
                )
                .await
                .map_err(|e| format!("Failed to analyze screenshot: {}", e))?;

            // Re-acquire lock to insert tasks
            let db = state.db.lock().await;

            // Insert tasks from AI analysis
            if result.tasks.is_empty() {
                tracing::info!("AI found no tasks, creating default task for screenshot");
                db.insert_task(
                    Some(&screenshot_id),
                    &format!("Review: {}", screenshot.filename),
                    Some(&result.extracted_text),
                    Some(&category),
                    Some(0.5),
                )
                .await
                .map_err(|e| format!("Failed to insert default task: {}", e))?;
            } else {
                for task in &result.tasks {
                    db.insert_task_with_reminder_and_priority(
                        Some(&screenshot_id),
                        &task.title,
                        task.description.as_deref(),
                        Some(&category),
                        Some(task.confidence),
                        task.reminder_at.as_deref(),
                        task.priority,
                    )
                    .await
                    .map_err(|e| format!("Failed to insert task: {}", e))?;
                }
            }

            tracing::info!(
                "✅ Created {} task(s) for screenshot {} in category {}",
                if result.tasks.is_empty() {
                    1
                } else {
                    result.tasks.len()
                },
                screenshot_id,
                category
            );
        } else {
            tracing::info!(
                "Screenshot {} already has tasks, skipping task creation",
                screenshot_id
            );
        }
    } else {
        tracing::info!(
            "Category '{}' does not create tasks, skipping task creation",
            category
        );
    }

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("screenshot-category-updated", &screenshot_id) {
            tracing::warn!("Failed to emit screenshot-category-updated event: {}", e);
        }
    }

    Ok(())
}

#[derive(Serialize)]
pub struct TaskPreview {
    pub title: String,
    pub description: Option<String>,
    pub priority: i64,
    pub due_date: Option<String>,
    pub status: String,
}

#[derive(Serialize)]
pub struct SearchResult {
    #[serde(flatten)]
    pub screenshot: Screenshot,
    pub task: Option<TaskPreview>,
    pub task_count: i64,
}

#[tauri::command]
#[allow(clippy::type_complexity)]
pub async fn search_screenshots(
    state: State<'_, AppState>,
    query: String,
    use_semantic: bool,
    limit: Option<i64>,
) -> Result<Vec<SearchResult>, String> {
    let limit = limit.unwrap_or(20);

    let screenshots = if !use_semantic || query.trim().is_empty() {
        // Use Full-Text Search to search across all fields
        let db = state.db.lock().await;
        db.search_by_text(&query, limit)
            .await
            .map_err(|e| format!("Failed to search screenshots: {}", e))?
    } else {
        // Semantic search
        let db = state.db.lock().await;

        // Get API key from settings
        let settings = db
            .get_settings()
            .await
            .map_err(|e| format!("Failed to get settings: {}", e))?;

        let api_key = settings
            .openai_api_key
            .ok_or_else(|| "OpenAI API key not configured".to_string())?;

        // Create AI client and generate embedding for query
        let ai_client = AIClient::new(api_key, Some(settings.openai_model.clone()))
            .map_err(|e| format!("Failed to create AI client: {}", e))?;

        let query_embedding = ai_client
            .generate_embedding(&query)
            .await
            .map_err(|e| format!("Failed to generate query embedding: {}", e))?;

        // Search by embedding similarity
        db.search_by_embedding(&query_embedding, limit)
            .await
            .map_err(|e| format!("Failed to search by embedding: {}", e))?
    };

    // Enrich screenshots with task information
    let db = state.db.lock().await;
    let mut results = Vec::new();

    for screenshot in screenshots {
        // Get total task count for this screenshot
        let task_count: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM tasks WHERE screenshot_id = ?")
                .bind(&screenshot.id)
                .fetch_one(db.get_pool())
                .await
                .unwrap_or(0);

        // Get first task details (highest priority)
        let task_info: Result<Option<(String, Option<String>, i64, Option<String>, String)>, _> =
            sqlx::query_as(
                r#"
            SELECT title, description, priority, due_date, status
            FROM tasks
            WHERE screenshot_id = ?
            ORDER BY priority DESC, created_at ASC
            LIMIT 1
            "#,
            )
            .bind(&screenshot.id)
            .fetch_optional(db.get_pool())
            .await;

        let task = match task_info {
            Ok(Some((title, description, priority, due_date, status))) => Some(TaskPreview {
                title,
                description,
                priority,
                due_date,
                status,
            }),
            _ => None,
        };

        results.push(SearchResult {
            screenshot,
            task,
            task_count,
        });
    }

    Ok(results)
}

/// Get a single task by ID (used for opening tasks from notifications)
#[tauri::command]
pub async fn get_task_by_id(
    state: State<'_, AppState>,
    task_id: String,
) -> Result<Option<Task>, String> {
    let db = state.db.lock().await;
    let tasks = db
        .get_tasks(None, 10000, 0)
        .await
        .map_err(|e| format!("Failed to get tasks: {}", e))?;

    Ok(tasks.into_iter().find(|t| t.id == task_id))
}

/// Add a pending screenshot to vault (insert to DB and queue for processing)
#[tauri::command]
pub async fn add_pending_screenshot_to_vault(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    pending_id: String,
    notes: Option<String>,
) -> Result<String, String> {
    // Get the pending screenshot
    let pending_screenshot = {
        let mut pending = state.pending_screenshots.lock().await;
        pending
            .remove(&pending_id)
            .ok_or_else(|| "Pending screenshot not found".to_string())?
    };

    tracing::info!(
        "Adding pending screenshot to vault: {}",
        pending_screenshot.filename
    );

    // Add to dismissed set to prevent re-showing on subsequent filesystem events
    {
        let mut dismissed = state.dismissed_screenshots.lock().await;
        dismissed.insert(pending_screenshot.file_path.clone());
        tracing::info!("Added to dismissed set: {}", pending_screenshot.file_path);
    }

    // Insert into database
    let db = state.db.lock().await;
    let (screenshot_id, _is_new) = db
        .insert_screenshot(
            &pending_screenshot.file_path,
            &pending_screenshot.filename,
            pending_screenshot.file_size,
            "watcher",
        )
        .await
        .map_err(|e| format!("Failed to insert screenshot: {}", e))?;

    // Save notes if provided
    if let Some(notes_text) = notes {
        if !notes_text.is_empty() {
            db.update_screenshot_notes(&screenshot_id, &notes_text)
                .await
                .map_err(|e| format!("Failed to save notes: {}", e))?;
            tracing::info!("✅ Notes saved for screenshot");
        }
    }

    drop(db);

    tracing::info!("✅ Screenshot added to vault with ID: {}", screenshot_id);

    // Emit app-wide so the UI can refresh even if the main window focus changed.
    if let Err(e) = app.emit("screenshot-detected", screenshot_id.clone()) {
        tracing::warn!("Failed to emit screenshot-detected event: {}", e);
    }

    // Queue for processing
    if let Err(e) = state
        .processor
        .queue_screenshot(screenshot_id.clone(), pending_screenshot.file_path.clone())
        .await
    {
        tracing::warn!("Failed to queue screenshot for processing: {}", e);
    } else {
        tracing::info!("Screenshot queued for processing");
    }

    Ok(screenshot_id)
}

/// Dismiss a pending screenshot (remove from pending list, optionally delete file)
#[tauri::command]
pub async fn dismiss_pending_screenshot(
    state: State<'_, AppState>,
    pending_id: String,
    delete_file: bool,
) -> Result<(), String> {
    // Get and remove the pending screenshot
    let pending_screenshot = {
        let mut pending = state.pending_screenshots.lock().await;
        pending
            .remove(&pending_id)
            .ok_or_else(|| "Pending screenshot not found".to_string())?
    };

    tracing::info!(
        "Dismissing pending screenshot: {}",
        pending_screenshot.filename
    );

    // Add to dismissed set to prevent re-showing on subsequent filesystem events
    {
        let mut dismissed = state.dismissed_screenshots.lock().await;
        dismissed.insert(pending_screenshot.file_path.clone());
        tracing::info!("Added to dismissed set: {}", pending_screenshot.file_path);
    }

    // Optionally delete the file
    if delete_file {
        match std::fs::remove_file(&pending_screenshot.file_path) {
            Ok(_) => tracing::info!("Deleted screenshot file: {}", pending_screenshot.file_path),
            Err(e) => tracing::warn!("Failed to delete screenshot file: {}", e),
        }
    }

    tracing::info!("✅ Pending screenshot dismissed");
    Ok(())
}

/// Minimize the main window
#[tauri::command]
pub async fn minimize_window(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;

    if let Some(window) = app.get_webview_window("main") {
        window
            .minimize()
            .map_err(|e| format!("Failed to minimize window: {}", e))?;
        tracing::info!("✅ Window minimized");
    }

    Ok(())
}

/// Bring the main window to the front
#[tauri::command]
pub async fn bring_window_forward(app: tauri::AppHandle) -> Result<(), String> {
    focus_main_window(&app)?;
    tracing::info!("✅ Window brought to front");

    Ok(())
}

/// Clear all screenshots and tasks (reset database)
#[tauri::command]
pub async fn clear_all_data(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let db = state.db.lock().await;

    // Get all screenshot IDs before deletion
    let screenshots = db
        .get_screenshots(10000, 0)
        .await
        .map_err(|e| format!("Failed to get screenshots: {}", e))?;

    let screenshot_ids: Vec<String> = screenshots.iter().map(|s| s.id.clone()).collect();

    // Get all task IDs
    let tasks = db
        .get_tasks(None, 10000, 0)
        .await
        .map_err(|e| format!("Failed to get tasks: {}", e))?;

    let task_ids: Vec<String> = tasks.iter().map(|t| t.id.clone()).collect();

    // Delete all tasks
    if !task_ids.is_empty() {
        db.delete_tasks(&task_ids)
            .await
            .map_err(|e| format!("Failed to delete tasks: {}", e))?;
        tracing::info!("Deleted {} tasks", task_ids.len());
    }

    // Delete all screenshots
    if !screenshot_ids.is_empty() {
        db.delete_screenshots(&screenshot_ids)
            .await
            .map_err(|e| format!("Failed to delete screenshots: {}", e))?;
        tracing::info!("Deleted {} screenshots", screenshot_ids.len());
    }

    drop(db);

    // Emit event to main window only (not to transient windows like snipping overlay)
    if let Some(main_window) = app.get_webview_window("main") {
        if let Err(e) = main_window.emit("data-cleared", ()) {
            tracing::warn!("Failed to emit data-cleared event: {}", e);
        }
    }

    tracing::info!("✅ All data cleared successfully");

    Ok(())
}

/// Get diagnostics about the watcher status
#[derive(Serialize)]
pub struct WatcherDiagnostics {
    pub watched_folders: Vec<String>,
    pub folder_exists: Vec<bool>,
    pub default_folder: Option<String>,
    pub default_folder_exists: bool,
    pub has_valid_folders: bool,
    pub recommendations: Vec<String>,
}

#[tauri::command]
pub async fn get_watcher_diagnostics(
    state: State<'_, AppState>,
) -> Result<WatcherDiagnostics, String> {
    // Get watched folders from settings
    let watched_paths = crate::watcher::get_watched_folders(&state).await;

    let watched_folders: Vec<String> = watched_paths
        .iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect();

    let folder_exists: Vec<bool> = watched_paths.iter().map(|p| p.exists()).collect();

    // Get default folder
    let default_path = get_default_watched_folder().await?;
    let default_exists = default_path
        .as_ref()
        .map(|p| std::path::Path::new(p).exists())
        .unwrap_or(false);

    let has_valid_folders = !watched_paths.is_empty();

    // Generate recommendations
    let mut recommendations = Vec::new();

    if !has_valid_folders {
        if let Some(ref default) = default_path {
            if !default_exists {
                recommendations.push(format!(
                    "Create the default Screenshots folder: {}",
                    default
                ));
                recommendations.push("Or configure custom folders in Settings".to_string());
            }
        } else {
            recommendations.push("Configure watched folders in Settings".to_string());
        }
    } else if watched_folders
        .iter()
        .zip(&folder_exists)
        .any(|(_, exists)| !exists)
    {
        recommendations.push("Some configured folders don't exist - check Settings".to_string());
    }

    if recommendations.is_empty() {
        recommendations.push("Watcher is running normally".to_string());
    }

    Ok(WatcherDiagnostics {
        watched_folders,
        folder_exists,
        default_folder: default_path,
        default_folder_exists: default_exists,
        has_valid_folders,
        recommendations,
    })
}

/// Set onboarding completed status
#[tauri::command]
pub async fn set_onboarding_completed(
    state: State<'_, AppState>,
    completed: bool,
) -> Result<(), String> {
    let db = state.db.lock().await;
    db.set_onboarding_completed(completed)
        .await
        .map_err(|e| format!("Failed to set onboarding status: {}", e))
}

/// Get current platform (Windows, macOS, or Linux)
#[tauri::command]
pub async fn get_platform() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    return Ok("windows".to_string());

    #[cfg(target_os = "macos")]
    return Ok("darwin".to_string());

    #[cfg(target_os = "linux")]
    return Ok("linux".to_string());

    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    return Ok("unknown".to_string());
}
