//! Ikon di dekat jam, dan pintasan yang berlaku di semua aplikasi.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{Builder as Shortcuts, GlobalShortcutExt, ShortcutState};

use crate::window;

const SHORTCUT: &str = "Ctrl+Alt+W";

/// Kapan Quit terakhir dipilih.
#[derive(Default)]
struct Quitting(Mutex<Option<Instant>>);

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    app.manage(Quitting::default());

    app.plugin(
        Shortcuts::new()
            .with_handler(|app, _, event| {
                if event.state() == ShortcutState::Pressed {
                    window::toggle_main(app);
                }
            })
            .build(),
    )?;
    // Gagal bila aplikasi lain sudah memakainya; menunya lalu tidak menyebutnya.
    let registered = app.global_shortcut().register(SHORTCUT).is_ok();

    let mut open = MenuItemBuilder::with_id("open", "Open WekanzSpace");
    if registered {
        open = open.accelerator(SHORTCUT);
    }
    let open = open.build(app)?;
    let mut menu = MenuBuilder::new(app).item(&open);
    if tauri::is_dev() {
        menu = menu.text("phone", "Open phone view");
    }
    let menu = menu.separator().text("quit", "Quit").build()?;

    let mut tray = TrayIconBuilder::new()
        .tooltip("WekanzSpace")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => window::show_main(app),
            "phone" => window::show_phone(app),
            "quit" => quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                window::show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

/// Aplikasinya berhenti sendiri setelah jendela terakhirnya tertutup.
fn quit(app: &AppHandle) {
    let before = app
        .state::<Quitting>()
        .0
        .lock()
        .unwrap()
        .replace(Instant::now());
    // Dipilih lagi karena halamannya tidak mau menutup.
    if before.is_some_and(|at| at.elapsed() < Duration::from_secs(15)) {
        app.exit(0);
        return;
    }
    window::leave_all(app);
}
