//! Jendela yang membuka websitenya. Websitenya tidak diberi akses ke perintah
//! Tauri; semua yang khas desktop diurus dari sini.

use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::webview::{DownloadEvent, NewWindowFeatures, NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_window_state::AppHandleExt;

use crate::REMEMBERED;

pub const MAIN: &str = "main";
/// Jendela seukuran ponsel, hanya di `npm run desktop`.
const PHONE: &str = "phone";

/// Halaman kosong yang dituju jendela yang akan ditutup.
const LEFT: &str = "about:blank#left";
/// Halaman di folder offline/.
const OFFLINE: &str = "http://tauri.localhost/index.html";

pub fn show_main(app: &AppHandle) {
    show_or_open(app, MAIN);
}

pub fn show_phone(app: &AppHandle) {
    show_or_open(app, PHONE);
}

fn show_or_open(app: &AppHandle, label: &'static str) {
    if let Some(window) = app.get_webview_window(label) {
        show(&window);
        return;
    }
    // Membuat jendela dari dalam peristiwa jendela lain bisa macet di Windows.
    let app = app.clone();
    std::thread::spawn(move || open(&app, label, None));
}

/// Pintasannya juga menyembunyikan jendela yang sedang dipakai.
pub fn toggle_main(app: &AppHandle) {
    match app.get_webview_window(MAIN) {
        Some(window) if in_front(&window) => hide(&window),
        _ => show_main(app),
    }
}

/// `is_focused` milik Tauri tidak menghitung fokus di dalam halamannya.
#[cfg(windows)]
fn in_front(window: &WebviewWindow) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    window
        .hwnd()
        .is_ok_and(|hwnd| hwnd == unsafe { GetForegroundWindow() })
}
#[cfg(not(windows))]
fn in_front(window: &WebviewWindow) -> bool {
    window.is_focused().unwrap_or(false)
}

fn show(window: &WebviewWindow) {
    let page: &tauri::Webview = window.as_ref();
    let _ = page.show();
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
    let _ = page.set_focus();
}

/// Halamannya ikut diberi tahu bahwa ia tidak terlihat, dan langsung menyimpan
/// yang belum tersimpan.
fn hide(window: &WebviewWindow) {
    let _ = window.hide();
    let page: &tauri::Webview = window.as_ref();
    let _ = page.hide();
}

/// Tombol X: jendela utama tetap ada di tray, jendela lain benar-benar ditutup.
pub fn close(window: &Window) {
    let app = window.app_handle();
    let Some(window) = app.get_webview_window(window.label()) else {
        return;
    };
    if window.label() == MAIN {
        let _ = app.save_window_state(REMEMBERED);
        hide(&window);
    } else {
        leave(window);
    }
}

pub fn leave_all(app: &AppHandle) {
    let _ = app.save_window_state(REMEMBERED);
    app.webview_windows().into_values().for_each(leave);
}

/// Tutup setelah halamannya menyimpan. Berpindah ke halaman kosong membuat
/// peringatan "belum tersimpan" milik websitenya tetap muncul bila perlu.
fn leave(window: WebviewWindow) {
    hide(&window);
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(800));
        let _ = window.navigate(LEFT.parse().unwrap());
        std::thread::sleep(Duration::from_millis(1500));
        // Masih ada berarti peringatannya sedang menunggu jawaban.
        if window
            .app_handle()
            .get_webview_window(window.label())
            .is_some()
        {
            show(&window);
        }
    });
}

/// `opener` diisi bila websitenya sendiri yang meminta jendela baru.
fn open(
    app: &AppHandle,
    label: &str,
    opener: Option<NewWindowFeatures>,
) -> tauri::Result<WebviewWindow> {
    let mut config = app.config().app.windows[0].clone();
    // `npm run desktop` membuka website yang berjalan di komputer ini.
    if tauri::is_dev()
        && let Some(url) = &app.config().build.dev_url
    {
        config.url = WebviewUrl::External(url.clone());
    }
    let WebviewUrl::External(site) = config.url.clone() else {
        panic!("url di tauri.conf.json harus alamat website");
    };
    config.label = label.into();
    if label == PHONE {
        (config.width, config.height) = (390.0, 780.0);
        (config.min_width, config.min_height) = (Some(320.0), Some(320.0));
        config.center = false;
    }
    if opener.is_some() {
        config.url = WebviewUrl::External("about:blank".parse().unwrap());
    }

    let last = Arc::new(Mutex::new(site.clone()));
    let mut builder = WebviewWindowBuilder::from_config(app, &config)?
        .on_document_title_changed(|window, title| {
            let _ = window.set_title(&title);
        })
        .on_page_load(|window, page| {
            if page.event() == PageLoadEvent::Finished && page.url().as_str() == LEFT {
                let _ = window.destroy();
            }
        })
        // Filenya masuk ke folder Downloads; tanpa ini selesainya tidak terlihat.
        .on_download(|page, event| {
            if let DownloadEvent::Finished {
                path: Some(path), ..
            } = event
            {
                let _ = page.opener().reveal_item_in_dir(path);
            }
            true
        })
        .on_navigation({
            let (app, site, last) = (app.clone(), site.clone(), last.clone());
            move |url| {
                if url.origin() == site.origin() {
                    if url.scheme() != "blob" {
                        *last.lock().unwrap() = url.clone();
                    }
                    return true;
                }
                if url.scheme() == "about" || url.as_str().starts_with(OFFLINE) {
                    return true;
                }
                open_outside(&app, url);
                false
            }
        })
        .on_new_window({
            let app = app.clone();
            move |url, features| {
                if url.origin() == site.origin() {
                    static COUNT: AtomicU32 = AtomicU32::new(1);
                    let label = format!("page-{}", COUNT.fetch_add(1, Ordering::Relaxed));
                    if let Ok(window) = open(&app, &label, Some(features)) {
                        return NewWindowResponse::Create { window };
                    }
                } else {
                    open_outside(&app, &url);
                }
                NewWindowResponse::Deny
            }
        });
    if let Some(features) = opener {
        builder = builder.window_features(features);
    }

    let window = builder.build()?;
    #[cfg(windows)]
    if label == PHONE {
        act_like_phone(&window)?;
    }
    // Folder offline/ tidak ikut disajikan oleh `npm run desktop`.
    #[cfg(windows)]
    if !tauri::is_dev() {
        show_offline_page(&window, last)?;
    }
    Ok(window)
}

/// Tautan keluar dibuka di browser atau aplikasi email, bukan di sini.
fn open_outside(app: &AppHandle, url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto" | "tel") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

/// Klik menjadi sentuhan dan halamannya mengira dibuka di Chrome Android.
#[cfg(windows)]
fn act_like_phone(window: &WebviewWindow) -> tauri::Result<()> {
    use windows::core::HSTRING;

    const SETTINGS: [(&str, &str); 4] = [
        // Ukuran 0 berarti mengikuti jendelanya.
        (
            "Emulation.setDeviceMetricsOverride",
            r#"{"width":0,"height":0,"deviceScaleFactor":0,"mobile":true}"#,
        ),
        (
            "Emulation.setTouchEmulationEnabled",
            r#"{"enabled":true,"maxTouchPoints":5}"#,
        ),
        (
            "Emulation.setEmitTouchEventsForMouse",
            r#"{"enabled":true,"configuration":"mobile"}"#,
        ),
        (
            "Emulation.setUserAgentOverride",
            r#"{"userAgent":"Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36","platform":"Android"}"#,
        ),
    ];
    window.with_webview(|webview| {
        let Ok(core) = (unsafe { webview.controller().CoreWebView2() }) else {
            return;
        };
        for (method, settings) in SETTINGS {
            let (method, settings) = (HSTRING::from(method), HSTRING::from(settings));
            let _ = unsafe { core.CallDevToolsProtocolMethod(&method, &settings, None) };
        }
    })
}

/// Ganti halaman galat bawaan bila websitenya tidak terjangkau.
#[cfg(windows)]
fn show_offline_page(window: &WebviewWindow, last: Arc<Mutex<Url>>) -> tauri::Result<()> {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use webview2_com::NavigationCompletedEventHandler;
    use windows::core::BOOL;

    const UNREACHABLE: [COREWEBVIEW2_WEB_ERROR_STATUS; 7] = [
        COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT,
        COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED,
        COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET,
        COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED,
        COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED,
        COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE,
        COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT,
    ];

    let shown = window.clone();
    window.with_webview(move |webview| {
        let handler = NavigationCompletedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()) };
            let mut success = BOOL::default();
            let mut status = COREWEBVIEW2_WEB_ERROR_STATUS::default();
            unsafe {
                args.IsSuccess(&mut success)?;
                args.WebErrorStatus(&mut status)?;
            }
            if !success.as_bool() && UNREACHABLE.contains(&status) {
                let mut page: Url = OFFLINE.parse().unwrap();
                page.set_fragment(Some(last.lock().unwrap().as_str()));
                let _ = shown.navigate(page);
            }
            Ok(())
        }));
        unsafe {
            if let Ok(core) = webview.controller().CoreWebView2() {
                let _ = core.add_NavigationCompleted(&handler, &mut Default::default());
            }
        }
    })
}
