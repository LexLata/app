// Adapter für die Systemdialoge der generierten Android- und iOS-Projekte.
use serde::de::DeserializeOwned;
use serde_json::Value;
use tauri::{Runtime, Webview};

#[cfg(target_os = "android")]
use tauri::{plugin::PluginHandle, Manager, Wry};

#[cfg(target_os = "android")]
struct AndroidDateiaustausch(PluginHandle<Wry>);

#[cfg(target_os = "android")]
pub(crate) fn einrichten() -> tauri::plugin::TauriPlugin<Wry> {
    tauri::plugin::Builder::new("dateiaustausch")
        .setup(|app, api| {
            let handle = api.register_android_plugin("org.lexlata", "DateiaustauschPlugin")?;
            app.manage(AndroidDateiaustausch(handle));
            Ok(())
        })
        .build()
}

#[cfg(target_os = "android")]
pub(super) async fn ausfuehren<T: DeserializeOwned, R: Runtime>(
    webview: &Webview<R>,
    befehl: &str,
    argumente: Value,
) -> Result<T, String> {
    webview
        .app_handle()
        .state::<AndroidDateiaustausch>()
        .0
        .run_mobile_plugin_async(befehl, argumente)
        .await
        .map_err(|_| "Der Android-Dateivorgang konnte nicht ausgeführt werden.".into())
}

#[cfg(target_os = "ios")]
pub(super) async fn ausfuehren<T: DeserializeOwned, R: Runtime>(
    webview: &Webview<R>,
    befehl: &str,
    argumente: Value,
) -> Result<T, String> {
    use std::ffi::{c_char, c_void, CStr, CString};
    use tokio::sync::oneshot;

    type Rueckmeldung = oneshot::Sender<Vec<u8>>;
    extern "C" {
        fn lexlata_mobiler_dateiaustausch(
            webview: *mut c_void,
            befehl: *const c_char,
            argumente: *const c_char,
            kontext: usize,
            antworten: extern "C" fn(usize, *const c_char),
        );
    }

    extern "C" fn antworten(kontext: usize, json: *const c_char) {
        // SAFETY: UIKit ruft den Callback genau einmal mit der unveränderten
        // Box-Adresse und einem bis zum Callback-Ende gültigen C-String auf.
        let (senden, daten) = unsafe {
            (
                Box::from_raw(kontext as *mut Rueckmeldung),
                CStr::from_ptr(json).to_bytes().to_owned(),
            )
        };
        let _ = senden.send(daten);
    }

    let fehler = || "Der iOS-Dateivorgang konnte nicht ausgeführt werden.".to_owned();
    let befehl = CString::new(befehl).map_err(|_| fehler())?;
    let argumente = CString::new(argumente.to_string()).map_err(|_| fehler())?;
    let (senden, empfangen) = oneshot::channel::<Vec<u8>>();
    webview
        .with_webview(move |webview| {
            let kontext = Box::into_raw(Box::new(senden)) as usize;
            // SAFETY: Tauri liefert den WKWebView-Zeiger in diesem Closure auf
            // dem Hauptthread. Beide CString-Werte leben über den Aufruf.
            // Der Callback übernimmt die Box.
            unsafe {
                lexlata_mobiler_dateiaustausch(
                    webview.inner(),
                    befehl.as_ptr(),
                    argumente.as_ptr(),
                    kontext,
                    antworten,
                )
            };
        })
        .map_err(|_| fehler())?;
    let json = empfangen.await.map_err(|_| fehler())?;
    serde_json::from_slice(&json).map_err(|_| fehler())
}

#[cfg(all(test, not(mobile)))]
type TestdialogFunktion = dyn Fn(&str, Value) -> Value + Send + Sync;

#[cfg(all(test, not(mobile)))]
pub(super) struct TestSystemdialog(pub Box<TestdialogFunktion>);

#[cfg(all(test, not(mobile)))]
pub(super) async fn ausfuehren<T: DeserializeOwned, R: Runtime>(
    webview: &Webview<R>,
    befehl: &str,
    argumente: Value,
) -> Result<T, String> {
    use tauri::Manager;

    let dialog = webview.state::<TestSystemdialog>();
    serde_json::from_value((dialog.0)(befehl, argumente)).map_err(|fehler| fehler.to_string())
}
