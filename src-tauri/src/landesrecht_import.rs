// Landesrecht-Import (landesrecht-bw.de) – Befehle für den HTML-Abruf.
//
// Hintergrund: landesrecht-bw.de ist eine vollständige React-SPA. Das vom
// Server gelieferte HTML ist nur eine leere Hülle (Lade-Spinner); der
// eigentliche Inhalt inkl. des Tab-Links "Aktuelle Gesamtausgabe" wird erst
// clientseitig gerendert. Ein reiner fetch() kann diesen Inhalt daher
// grundsätzlich nicht liefern – stattdessen wird hier eine unsichtbare native
// Browseransicht verwendet (Desktop: Hintergrundfenster, siehe
// hintergrundfenster.rs; iOS/Android: natives Plugin, siehe mobil.rs), die die
// Seite lädt, per injiziertem JS auf den Link klickt und anschließend das
// gerenderte DOM ausliest (Ablauf siehe ablauf.rs).
//
// WICHTIG – warum kein invoke() UND kein Formular-Submit aus dem
// injizierten Skript:
// Zwei Versuche, das ausgelesene HTML aus dem Kontext der Fremd-Seite
// zurückzugeben, sind nachweislich gescheitert: landesrecht-bw.de sendet
// eine eigene Content-Security-Policy, deren `connect-src`-Direktive JEDEN
// invoke()-Aufruf blockiert (`ipc://`), UND deren `form-action`-Direktive
// JEDE Formular-Navigation blockiert (das zuvor genutzte
// "landesimport://"-URI-Schema). Beide Wege können von unserer Seite aus
// nicht umgangen werden – bitte nicht erneut versuchen.
//
// Stattdessen wird das gerenderte DOM per nativem, plattformspezifischem
// "JS auswerten und Ergebnis zurückgeben" ausgelesen (siehe
// javascript_auswerten in landesrecht_import/{mac,linux,windows}.rs bzw. das
// native Plugin) – analog zu "Seite speichern unter" in Firefox: kein von der
// Seite selbst initiierter Vorgang, daher CSP-immun.
//
// Timing: Es wird per Polling auf DOM-Merkmale und die Stabilität der
// sichtbaren Textlänge gewartet, jeweils bis zu einer festen Obergrenze;
// Fristablauf ist auf allen Plattformen ein Fehler.
//
// Mobil wird nur das einzelne Gesetz abgerufen; Übersichts- und
// Dokumentseiten dienen der Importindex-Aktualisierung und bleiben Desktop.

use tauri::Url;

mod ablauf;
#[cfg(desktop)]
mod hintergrundfenster;
#[cfg(any(mobile, test))]
pub(crate) mod mobil;

#[cfg(all(desktop, target_os = "linux"))]
mod linux;
#[cfg(all(desktop, target_os = "macos"))]
mod mac;
#[cfg(all(desktop, target_os = "windows"))]
mod windows;

use ablauf::{gesamtausgabe_auslesen, mit_bereinigung};
#[cfg(desktop)]
use hintergrundfenster::{hintergrund_ansicht_erzeugen, hintergrund_ansicht_schliessen};
#[cfg(mobile)]
use mobil::{hintergrund_ansicht_erzeugen, hintergrund_ansicht_schliessen};

/// Einzig erlaubter Host für Landesrecht-BW-Abrufe. Alle Befehle laufen durch
/// hintergrund_ansicht_erzeugen – die Prüfung dort statt einzeln in jedem
/// Befehl deckt daher auch lade_landesrecht_dokumentseite ab, dessen
/// `url`-Parameter (anders als `kuerzel`/`dok_id`) unverändert von der
/// TS-Seite übernommen wird. Defense in Depth: verhindert, dass ein
/// kompromittierter oder fehlerhaft geparster Link (siehe indexErstellungBW.ts)
/// eine Browseransicht mit beliebiger URL samt nativer JS-Auswertung öffnet.
const ERLAUBTER_LANDESRECHT_HOST: &str = "www.landesrecht-bw.de";

/// Prüft Anfangsadresse und spätere Hauptseiten-Navigation nach demselben Vertrag.
fn ist_landesrecht_navigation_erlaubt(ziel: &Url) -> bool {
    ziel.host_str() == Some(ERLAUBTER_LANDESRECHT_HOST)
        && ziel.scheme() == "https"
        && ziel.port_or_known_default() == Some(443)
        && ziel.username().is_empty()
        && ziel.password().is_none()
}

/// Lädt die aktuelle Gesamtausgabe eines Gesetzes (Baden-Württemberg)
/// über eine unsichtbare Browseransicht und liefert das gerenderte HTML zurück.
/// `kuerzel` wird unverändert (case-sensitiv) in die URL eingesetzt.
#[tauri::command]
pub async fn lade_gesetz_html_bw(app: tauri::AppHandle, kuerzel: String) -> Result<String, String> {
    // Schrittdiagnose gibt es nur für den Entwicklerlauf im Entwicklungsbau.
    #[cfg(all(desktop, debug_assertions))]
    let diagnose = crate::commands::entwicklerlauf::beobachte_bw(&kuerzel);
    let melde = |_schritt: &str| {
        #[cfg(all(desktop, debug_assertions))]
        if let Some(d) = &diagnose {
            d.schritt(_schritt);
        }
    };
    melde("Hintergrundfenster anlegen");
    let start_url = format!("https://www.landesrecht-bw.de/perma?j={kuerzel}_BW");
    let ansicht = hintergrund_ansicht_erzeugen(&app, "landesimport", &start_url).await?;

    mit_bereinigung(gesamtausgabe_auslesen(&ansicht, &melde), || async {
        melde("Hintergrundfenster schließen");
        let ergebnis = hintergrund_ansicht_schliessen(&ansicht).await;
        match &ergebnis {
            Ok(()) => melde("Hintergrundfenster geschlossen; Abruf wird zurückgegeben"),
            Err(_) => melde("Fensterabschluss fehlgeschlagen; Abruffehler wird zurückgegeben"),
        }
        ergebnis
    })
    .await
}

/// Lädt eine "Systematische Übersicht"-Seite des Landesrechts BW (z. B. die
/// Abschnitts-Übersicht "5 Verteidigung") und liefert das gerenderte HTML
/// zurück. Anders als bei `lade_gesetz_html_bw` ist hier kein Klick auf einen
/// Tab-Link nötig – die Tabelle mit Gesetzes-Links steht direkt nach dem Laden
/// im DOM. `dok_id` wird unverändert (case-sensitiv) in die URL eingesetzt,
/// z. B. "jlr-BWFFNAbsch5".
#[cfg(desktop)]
#[tauri::command]
pub async fn lade_landesrecht_uebersichtsseite(
    app: tauri::AppHandle,
    dok_id: String,
) -> Result<String, String> {
    let start_url = format!("https://www.landesrecht-bw.de/perma?d={dok_id}");
    let fenster = hintergrund_ansicht_erzeugen(&app, "landesrecht-uebersicht", &start_url).await?;
    mit_bereinigung(ablauf::uebersichtsseite_auslesen(&fenster), || {
        hintergrund_ansicht_schliessen(&fenster)
    })
    .await
}

/// Lädt eine einzelne Gesetzesdokumentseite des Landesrechts BW und liefert
/// das gerenderte HTML zurück. Dient dem Nachladen des "guten" Permalinks
/// (perma?j=..., siehe TS-seitiges leseGuterPermalink in indexErstellungBW.ts)
/// für Gesetze, für die nur der "schlechte" Permalink (perma?d=...) bekannt
/// ist – auf den Systematik-Übersichtsseiten ist der gute Permalink seit einer
/// Format-Umstellung von juris.de nicht mehr enthalten, wohl aber auf der
/// Dokumentseite selbst. `url` wird unverändert übernommen.
#[cfg(desktop)]
#[tauri::command]
pub async fn lade_landesrecht_dokumentseite(
    app: tauri::AppHandle,
    url: String,
) -> Result<String, String> {
    let fenster = hintergrund_ansicht_erzeugen(&app, "landesrecht-dokument", &url).await?;
    mit_bereinigung(ablauf::dokumentseite_auslesen(&fenster), || {
        hintergrund_ansicht_schliessen(&fenster)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn portal_navigation_bleibt_moeglich() {
        for url in [
            "https://www.landesrecht-bw.de/perma?j=BauO_BW",
            "https://www.landesrecht-bw.de/bsbw/document/jlr-BauOBW2010V7P1",
            "https://www.landesrecht-bw.de:443/bsbw/search#inhalt",
        ] {
            assert!(
                ist_landesrecht_navigation_erlaubt(&url.parse().unwrap()),
                "{url}"
            );
        }
    }

    #[test]
    fn fremde_navigation_und_hosttaeuschung_werden_abgelehnt() {
        for url in [
            "https://example.org/",
            "https://sub.www.landesrecht-bw.de/",
            "https://landesrecht-bw.de/",
            "http://www.landesrecht-bw.de/",
            "ftp://www.landesrecht-bw.de/",
            "javascript:alert(1)",
            "file:///tmp/portal.html",
            "about:blank",
            "https://www.landesrecht-bw.de:444/",
            "https://www.landesrecht-bw.de:80/",
            "https://name@www.landesrecht-bw.de/",
            "https://name:passwort@www.landesrecht-bw.de/",
            "https://www.landesrecht-bw.de@example.org/",
            "https://www.landesrecht-bw.de.example.org/",
            "https://www.landesrecht-bw.de./",
        ] {
            assert!(
                !ist_landesrecht_navigation_erlaubt(&url.parse().unwrap()),
                "{url}"
            );
        }
    }
}
