pub mod claude;
pub mod desktop;
pub mod music;
pub mod notify;
pub mod project;
pub mod store;
pub mod supervisor;
pub mod vault;
pub mod windows;

use tauri::Manager;

#[tauri::command]
fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    use claude::commands::*;
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        // The main webview holds the IPC: it only ever shows the app's own page (a dropped link must not replace it).
        // An inline plugin, not a dependency: Tauri's only navigation hook for a window built from the config.
        .plugin(
            tauri::plugin::Builder::<tauri::Wry>::new("main-navigation")
                .on_navigation(|webview, url| {
                    let ok = webview.label() != "main" || own_page(url);
                    if !ok {
                        eprintln!("[main] navigation refusée vers {}", url.scheme());
                    }
                    ok
                })
                .build(),
        )
        .setup(|app| {
            let store = store::Store::open(app.path().app_data_dir()?)?;
            app.manage(claude::Claude::new(store));
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                let claude = window.state::<claude::Claude>();
                tauri::async_runtime::block_on(claude.close_all());
                // Otherwise Atelier keeps running with only Instagram left.
                let _ = windows::commands::pause_window_close(window.app_handle().clone());
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_version,
            session_start,
            session_send,
            session_interrupt,
            session_set_model,
            session_set_permission_mode,
            session_set_effort,
            session_models,
            session_info,
            session_rewind,
            permission_respond,
            session_close,
            sessions_list,
            session_history,
            settings_get,
            settings_set,
            usage_summary,
            music::commands::music_players,
            music::commands::music_status,
            music::commands::music_control,
            music::commands::music_set_volume,
            desktop::pick_folder,
            desktop::clipboard::clipboard_image,
            desktop::music_open,
            desktop::memory_open,
            windows::commands::pause_window_open,
            windows::commands::pause_window_close,
            windows::commands::pause_panel_toggle,
            windows::commands::pause_open_browser,
            vault::commands::vault_list,
            vault::commands::vault_recent,
            vault::commands::vault_read,
            vault::commands::vault_search,
            vault::commands::vault_open,
            vault::commands::vault_append_journal,
            project::commands::project_info,
            project::commands::graph_summary,
            project::commands::graph_update,
            project::commands::graph_data,
            project::commands::project_files,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Atelier");
}

#[cfg(test)]
mod tests {
    #[test]
    fn app_version_matches_cargo() {
        assert_eq!(super::app_version(), env!("CARGO_PKG_VERSION"));
    }
}

/// The bundled app (`tauri://localhost`) and, in debug builds only, the Vite dev server.
fn own_page(url: &tauri::Url) -> bool {
    match url.host_str() {
        Some("localhost") if url.scheme() == "tauri" => true,
        Some("tauri.localhost") => true,
        Some("localhost") => cfg!(debug_assertions) && url.port() == Some(1420),
        _ => false,
    }
}

#[cfg(test)]
mod navigation_tests {
    #[test]
    fn main_webview_stays_on_the_app() {
        let ok = |u: &str| super::own_page(&u.parse().unwrap());
        assert!(ok("tauri://localhost/"));
        assert!(ok("tauri://localhost/index.html"));
        assert!(ok("http://localhost:1420/"));
        assert!(!ok("https://example.com/"));
        assert!(!ok("https://localhost.evil.example/"));
        assert!(!ok("http://localhost:8080/"));
        assert!(!ok("file:///etc/passwd"));
        assert!(!ok("data:text/html,x"));
    }
}
