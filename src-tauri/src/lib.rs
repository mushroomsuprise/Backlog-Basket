#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        // Persists the basket, goals and settings as JSON in the OS app-data dir.
        .plugin(tauri_plugin_store::Builder::new().build())
        // Backup export/import: a save/open dialog, then read/write the picked file.
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .run(tauri::generate_context!())
        .expect("error while running Backlog Basket");
}
