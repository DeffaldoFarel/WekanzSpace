// Tanpa jendela terminal di belakang aplikasinya.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod tray;
mod window;

use tauri::WindowEvent;
use tauri_plugin_window_state::StateFlags;

/// Yang diingat dari jendela utama saat aplikasinya dibuka lagi.
pub const REMEMBERED: StateFlags = StateFlags::SIZE
    .union(StateFlags::POSITION)
    .union(StateFlags::MAXIMIZED);

fn main() {
    tauri::Builder::default()
        // Harus yang pertama: aplikasi yang dibuka dua kali cukup menampilkan
        // jendela yang sudah ada.
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if tauri::is_dev() && args.iter().any(|arg| arg == "--phone") {
                window::show_phone(app)
            } else {
                window::show_main(app)
            }
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(REMEMBERED)
                .with_filter(|label| label == window::MAIN)
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                window::close(window);
            }
        })
        .setup(|app| {
            window::show_main(app.handle());
            tray::create(app.handle())?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("WekanzSpace tidak bisa dijalankan");
}
