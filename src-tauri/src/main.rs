// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai;
mod commands;
mod db;
mod processor;
mod watcher;

use std::sync::Arc;
use tauri::Manager;
use tokio::sync::Mutex;
use tracing_subscriber;

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Mutex<db::Database>>,
    pub processor: Arc<processor::BackgroundProcessor>,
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
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::update_settings,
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
            commands::search_screenshots,
        ])
        .setup(move |app| {
            // Get app handle
            let app_handle = app.handle().clone();

            // Initialize background processor with app_handle
            let processor = processor::BackgroundProcessor::new(db_arc.clone(), app_handle.clone());

            let app_state = AppState {
                db: db_arc.clone(),
                processor: Arc::new(processor),
            };

            // Manage the state
            app.manage(app_state.clone());

            // Start file watcher in background
            tauri::async_runtime::spawn(async move {
                if let Err(e) = watcher::start_watcher(app_handle, app_state).await {
                    tracing::error!("File watcher error: {}", e);
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
