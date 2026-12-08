// Kleine native Abfrage für den Tastaturstandard der mobilen App-Hülle.
use serde::Serialize;

#[derive(Serialize)]
#[cfg_attr(target_os = "android", derive(serde::Deserialize))]
#[serde(rename_all = "lowercase")]
pub(crate) enum Geraeteklasse {
    Handy,
    Tablet,
}

#[tauri::command]
pub(crate) async fn mobile_geraeteklasse_lesen(app: tauri::AppHandle) -> Option<Geraeteklasse> {
    #[cfg(target_os = "android")]
    {
        android::lesen(app).await
    }
    #[cfg(target_os = "ios")]
    {
        ios_lesen(app).await
    }
}

#[cfg(target_os = "android")]
pub(crate) use android::einrichten;

#[cfg(target_os = "android")]
mod android {
    use super::Geraeteklasse;
    use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
    use tauri::{AppHandle, Manager, Wry};

    struct GeraeteklassenPlugin(PluginHandle<Wry>);

    pub(crate) fn einrichten() -> TauriPlugin<Wry> {
        Builder::new("geraeteklasse")
            .setup(|app, api| {
                let handle = api.register_android_plugin("org.lexlata", "GeraeteklassePlugin")?;
                app.manage(GeraeteklassenPlugin(handle));
                Ok(())
            })
            .build()
    }

    pub(super) async fn lesen(app: AppHandle) -> Option<Geraeteklasse> {
        #[derive(serde::Deserialize)]
        struct Antwort {
            klasse: Option<Geraeteklasse>,
        }
        let plugin = app.state::<GeraeteklassenPlugin>();
        let antwort: Antwort = plugin.0.run_mobile_plugin_async("lesen", ()).await.ok()?;
        antwort.klasse
    }
}

#[cfg(target_os = "ios")]
async fn ios_lesen(app: tauri::AppHandle) -> Option<Geraeteklasse> {
    use objc2::MainThreadMarker;
    use objc2_ui_kit::{UIDevice, UIUserInterfaceIdiom};

    let (senden, empfangen) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let geraete_idiom = MainThreadMarker::new()
            .map(|hauptthread| UIDevice::currentDevice(hauptthread).userInterfaceIdiom());
        let klasse = match geraete_idiom {
            Some(UIUserInterfaceIdiom::Phone) => Some(Geraeteklasse::Handy),
            Some(UIUserInterfaceIdiom::Pad) => Some(Geraeteklasse::Tablet),
            _ => None,
        };
        let _ = senden.send(klasse);
    })
    .ok()?;
    empfangen.await.ok().flatten()
}
