// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai;
mod commands;
mod db;
mod processor;
mod reminder_checker;
mod snipping;
mod watcher;

use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use tauri::Manager;
use tokio::sync::Mutex;

#[derive(Debug, Clone)]
pub struct PendingScreenshot {
    pub file_path: String,
    pub filename: String,
    pub file_size: Option<i64>,
}

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Mutex<db::Database>>,
    pub processor: Arc<processor::BackgroundProcessor>,
    pub pending_screenshots: Arc<Mutex<HashMap<String, PendingScreenshot>>>,
    pub dismissed_screenshots: Arc<Mutex<HashSet<String>>>, // Track dismissed file paths to prevent re-showing
    pub snipping_capture: Arc<Mutex<Option<image::DynamicImage>>>, // Store full-screen capture for snipping tool
    pub snipping_overlay_active: Arc<Mutex<bool>>, // Prevent multiple simultaneous overlay creations
}

#[tokio::main]
async fn main() {
    // Initialize tracing for logging
    tracing_subscriber::fmt::init();

    // Initialize database
    let db = db::Database::new()
        .await
        .expect("Failed to initialize database");

    let db_arc = Arc::new(Mutex::new(db));

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::update_settings,
            commands::set_launch_on_login,
            commands::get_screenshots,
            commands::start_watching,
            commands::process_screenshot,
            commands::get_tasks,
            commands::update_task_status,
            commands::create_task,
            commands::update_task,
            commands::validate_api_key,
            commands::test_api_key,
            commands::get_watched_folder,
            commands::get_default_watched_folder,
            commands::scan_for_screenshots,
            commands::delete_screenshot,
            commands::delete_screenshots,
            commands::delete_task,
            commands::delete_tasks,
            commands::get_custom_categories,
            commands::add_custom_category,
            commands::update_custom_category,
            commands::delete_custom_category,
            commands::update_screenshot_notes,
            commands::get_screenshot_notes,
            commands::update_screenshot_title,
            commands::update_screenshot_category,
            commands::search_screenshots,
            commands::get_task_by_id,
            commands::add_pending_screenshot_to_vault,
            commands::dismiss_pending_screenshot,
            commands::minimize_window,
            commands::bring_window_forward,
            commands::send_desktop_notification,
            commands::clear_all_data,
            commands::get_watcher_diagnostics,
            commands::set_onboarding_completed,
            commands::get_platform,
            snipping::capture_snip_region,
            snipping::capture_snip_region_direct,
            snipping::show_snipping_overlay,
            snipping::register_snipping_shortcut,
            snipping::unregister_snipping_shortcut,
            snipping::update_snipping_shortcut,
            snipping::update_snipping_folder,
            snipping::clear_snipping_capture,
            snipping::get_snipping_preview_data,
        ])
        .setup(move |app| {
            // Get app handle
            let app_handle = app.handle().clone();

            // Initialize background processor with app_handle
            let processor = processor::BackgroundProcessor::new(db_arc.clone(), app_handle.clone());

            let app_state = AppState {
                db: db_arc.clone(),
                processor: Arc::new(processor),
                pending_screenshots: Arc::new(Mutex::new(HashMap::new())),
                dismissed_screenshots: Arc::new(Mutex::new(HashSet::new())),
                snipping_capture: Arc::new(Mutex::new(None)),
                snipping_overlay_active: Arc::new(Mutex::new(false)),
            };

            // Manage the state
            app.manage(app_state.clone());

            // Keep the OS autostart registration aligned with the persisted setting.
            let autostart_handle = app_handle.clone();
            let autostart_db = db_arc.clone();
            tauri::async_runtime::spawn(async move {
                let launch_on_login_enabled = {
                    let db = autostart_db.lock().await;
                    match db.get_settings().await {
                        Ok(settings) => settings.launch_on_login,
                        Err(error) => {
                            tracing::error!(
                                "Failed to load launch-on-login setting during setup: {}",
                                error
                            );
                            false
                        }
                    }
                };

                match commands::sync_launch_on_login_registration(
                    &autostart_handle,
                    launch_on_login_enabled,
                ) {
                    Ok(actual_enabled) => {
                        if actual_enabled != launch_on_login_enabled {
                            let db = autostart_db.lock().await;
                            if let Err(error) = db.update_launch_on_login(actual_enabled).await {
                                tracing::error!(
                                    "Failed to persist launch-on-login setting during setup: {}",
                                    error
                                );
                            }
                        }
                    }
                    Err(error) => {
                        tracing::error!(
                            "Failed to sync launch-on-login state during setup: {}",
                            error
                        );
                    }
                }
            });

            // Start file watcher in background
            let watcher_handle = app_handle.clone();
            let watcher_state = app_state.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = watcher::start_watcher(watcher_handle, watcher_state).await {
                    tracing::error!("File watcher error: {}", e);
                }
            });

            // Start reminder checker in background
            let reminder_handle = app_handle.clone();
            let reminder_db = db_arc.clone();
            tauri::async_runtime::spawn(async move {
                let checker = reminder_checker::ReminderChecker::new(reminder_db, reminder_handle);
                checker.start().await;
            });

            // Register snipping shortcut
            let snipping_handle = app_handle.clone();
            let snipping_state = app_state.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) =
                    snipping::register_snipping_shortcut_internal(snipping_handle, &snipping_state)
                        .await
                {
                    tracing::error!("Failed to register snipping shortcut: {}", e);
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
