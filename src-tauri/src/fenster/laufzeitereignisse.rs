//! Laufzeitereignisse der Tauri-App (nur Desktop): Beenden, Fokus, Theme, Menüsynchronisierung.
use tauri::Manager;

pub(crate) fn behandeln(app_handle: &tauri::AppHandle, event: tauri::RunEvent) {
    // Auf macOS bleibt die App nach dem letzten Fenster geöffnet.
    // Explizites Beenden einschließlich Entwicklerlauf reicht seinen Code weiter.
    if let tauri::RunEvent::ExitRequested { ref api, code, .. } = event {
        if super::beenden::beenden_verhindern(cfg!(target_os = "macos"), code) {
            api.prevent_exit();
        }
    }

    // Fokuswechsel: Das fokussierte Fenster liefert seinen fensterspezifischen
    // Menüzustand für die app-globale Menüleiste nach (menueZustandSync.ts).
    if let tauri::RunEvent::WindowEvent {
        ref label,
        event: tauri::WindowEvent::Focused(true),
        ..
    } = event
    {
        if super::ist_bedienfenster(label) {
            super::menue_fokus_merken(app_handle, label.as_str());
            super::menu_zustand_anfordern(app_handle, label.as_str());
        }
    }

    // Fensterlokale NSAppearance verändert NSApplication nicht.
    // Tauris System-ThemeChanged hält deshalb Menü-Icons auch dann
    // aktuell, wenn die App ein anderes Farbschema erzwingt.
    if let tauri::RunEvent::WindowEvent {
        ref label,
        event: tauri::WindowEvent::ThemeChanged(theme),
        ..
    } = event
    {
        if let Some(window) = app_handle.get_webview_window(label) {
            super::system_theme_melden(app_handle.clone(), window, theme == tauri::Theme::Dark);
        }
    }

    // "Schließen"/"Fenster schließen" im Ablage-Menü sollen grau sein,
    // wenn es kein sichtbares Fenster mehr gibt (siehe menu.rs). Da
    // Sichtbarkeit sich bei jedem Anzeigen/Schließen/Minimieren eines
    // BELIEBIGEN Fensters ändern kann, hier bei jedem WindowEvent neu
    // berechnen statt an einzelne Event-Varianten zu koppeln – die
    // Prüfung selbst ist billig (siehe effektiv_keine_fenster_offen).
    if let tauri::RunEvent::WindowEvent { ref event, .. } = event {
        if super::menue_bei_ereignis_synchronisieren(event) {
            super::fenster_abhaengige_menu_items_synchronisieren(app_handle);
        }
    }
}
