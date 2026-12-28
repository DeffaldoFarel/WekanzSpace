//! Aplikasi di ponsel: satu layar yang membuka websitenya. Tombol Kembali, file,
//! tautan keluar, dan halaman saat terputus diurus kode Kotlin di gen/android/.

use tauri::{App, Url, WebviewUrl, WebviewWindowBuilder};

/// Asal halaman di folder offline/.
const OFFLINE: &str = "http://tauri.localhost/";

#[tauri::mobile_entry_point]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| Ok(open(app)?))
        .run(tauri::generate_context!())
        .expect("WekanzSpace tidak bisa dijalankan");
}

fn open(app: &App) -> tauri::Result<()> {
    let mut config = app.config().app.windows[0].clone();
    if tauri::is_dev()
        && let Some(url) = &app.config().build.dev_url
    {
        config.url = WebviewUrl::External(url.clone());
    }
    let WebviewUrl::External(site) = config.url.clone() else {
        panic!("url di tauri.conf.json harus alamat website");
    };
    WebviewWindowBuilder::from_config(app, &config)?
        .on_navigation(move |url: &Url| {
            url.origin() == site.origin() || url.as_str().starts_with(OFFLINE)
        })
        .build()?;
    Ok(())
}
