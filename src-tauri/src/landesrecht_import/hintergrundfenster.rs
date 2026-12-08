// Landesrecht-Import – unsichtbares Desktop-Hintergrundfenster als
// Browseransicht: Erzeugen mit privatem Speicher und Navigationsgrenze,
// JavaScript-Auswertung über die plattformspezifischen Module (mac.rs,
// linux.rs, windows.rs) und Schließen mit nativer Abschlussbestätigung.

use std::time::Duration;
use tauri::{Url, WebviewUrl, WebviewWindowBuilder};

use super::ablauf::Browseransicht;
use super::{ist_landesrecht_navigation_erlaubt, ERLAUBTER_LANDESRECHT_HOST};

#[cfg(target_os = "linux")]
use super::linux::javascript_auswerten;
#[cfg(target_os = "macos")]
use super::mac::javascript_auswerten;
#[cfg(target_os = "windows")]
use super::windows::javascript_auswerten;

pub(super) type HintergrundAnsicht = tauri::WebviewWindow;

impl Browseransicht for tauri::WebviewWindow {
    async fn auswerten(&self, skript: &str) -> Result<String, String> {
        javascript_auswerten(self, skript).await
    }
}

/// Bestätigung ist das native Destroyed-Ereignis, nicht nur der Schließauftrag.
/// Keine synchrone Fensterverwaltungsabfrage innerhalb der asynchronen Frist.
async fn warte_auf_fensterabschluss(
    bestaetigung: impl std::future::Future<Output = ()>,
    frist: Duration,
    label: &str,
) -> Result<(), String> {
    tokio::time::timeout(frist, bestaetigung).await.map_err(|_| format!(
        "Zeitüberschreitung beim Schließen des Landesrecht-Import-Fensters „{label}“; native Abschlussbestätigung fehlt."
    ))
}

pub(super) async fn hintergrund_ansicht_schliessen(
    fenster: &HintergrundAnsicht,
) -> Result<(), String> {
    let abschluss = std::sync::Arc::new(tokio::sync::Notify::new());
    let bestaetigung = abschluss.clone();
    // Vor dem Auftrag registrieren: auch sofortiges Destroyed darf nicht verloren gehen.
    fenster.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed) {
            bestaetigung.notify_one();
        }
    });
    fenster.close().map_err(|e| {
        format!(
            "Landesrecht-Import-Fenster „{}“ konnte nicht geschlossen werden: {e}",
            fenster.label()
        )
    })?;
    warte_auf_fensterabschluss(
        abschluss.notified(),
        Duration::from_secs(5),
        fenster.label(),
    )
    .await
}

/// Erzeugt ein unsichtbares WebView-Hintergrundfenster für die übergebene
/// URL. Alle drei Abrufarten verwenden privaten Browserkomponentenspeicher,
/// dieselbe Navigationsgrenze und die Ablehnung sämtlicher neuer Fenster.
/// Portal-Seitenwechsel bleiben möglich; nachgeladene Ressourcen werden nicht
/// gefiltert. Anfangsadresse und Navigation erlauben nur Portal-HTTPS auf Port
/// 443 ohne Benutzerinfo.
pub(super) async fn hintergrund_ansicht_erzeugen(
    app: &tauri::AppHandle,
    label_praefix: &str,
    url: &str,
) -> Result<HintergrundAnsicht, String> {
    let label = format!(
        "{label_praefix}-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(|e| format!("Zeitstempel konnte nicht erzeugt werden: {e}"))?
            .as_nanos()
    );
    let ziel: Url = url
        .parse()
        .map_err(|e| format!("Ungültige URL „{url}“: {e}"))?;

    if !ist_landesrecht_navigation_erlaubt(&ziel) {
        return Err(format!(
            "URL „{url}“ zeigt nicht auf https://{ERLAUBTER_LANDESRECHT_HOST}/ – Landesrecht-Import-Fenster wird nicht geöffnet."
        ));
    }

    WebviewWindowBuilder::new(app, label.as_str(), WebviewUrl::External(ziel))
        .title("Landesrecht-Import (Hintergrund)")
        .inner_size(1000.0, 800.0)
        .visible(false)
        .incognito(true)
        .on_navigation(ist_landesrecht_navigation_erlaubt)
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
        .build()
        .map_err(|e| format!("WebView-Fenster konnte nicht erzeugt werden: {e}"))
}

#[cfg(test)]
mod tests {
    use super::super::ablauf::mit_bereinigung;
    use super::*;

    #[tokio::test]
    async fn fensterabschluss_erhaelt_bestaetigung_vor_dem_warten() {
        let signal = tokio::sync::Notify::new();
        signal.notify_one();
        assert!(
            warte_auf_fensterabschluss(signal.notified(), Duration::from_millis(50), "Test")
                .await
                .is_ok()
        );
    }

    #[tokio::test]
    async fn html_rueckgabe_wartet_auf_native_abschlussbestaetigung() {
        let signal = tokio::sync::Notify::new();
        let ergebnis = mit_bereinigung(async { Ok("HTML") }, || {
            warte_auf_fensterabschluss(signal.notified(), Duration::from_secs(1), "Test")
        });
        tokio::pin!(ergebnis);
        assert!(
            tokio::time::timeout(Duration::from_millis(1), &mut ergebnis)
                .await
                .is_err()
        );
        signal.notify_one();
        assert_eq!(ergebnis.await.unwrap(), "HTML");
    }

    #[tokio::test]
    async fn fehlende_native_abschlussbestaetigung_liefert_fehler_statt_html() {
        let fehler = mit_bereinigung(async { Ok("HTML") }, || {
            warte_auf_fensterabschluss(std::future::pending(), Duration::from_millis(1), "Test")
        })
        .await
        .unwrap_err();
        assert!(fehler.contains("native Abschlussbestätigung fehlt"));
    }
}
