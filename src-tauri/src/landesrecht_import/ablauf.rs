// Landesrecht-Import – plattformneutraler Abrufablauf im unsichtbaren
// Browser: Warten auf DOM-Merkmale, Klick auf „Aktuelle Gesamtausgabe“,
// Stabilitätsprüfung und Auslesen des gerenderten HTML. Der Ablauf kennt die
// native Ansicht nur über das Merkmal `Browseransicht` (JavaScript auswerten)
// und lässt sich daher mit einer Attrappe auf dem Host testen; Erzeugen und
// Schließen der Ansicht liegen in hintergrundfenster.rs (Desktop) bzw.
// mobil.rs (iOS/Android).
//
// Desktop und Mobil prüfen das Ergebnis gleich streng: Fehlender, nicht neu
// geladener oder nicht stabil werdender Inhalt ist ein Fehler. Übersichts- und
// Dokumentseite werden nur auf Desktop abgerufen (Importindex-Aktualisierung).

use std::future::Future;
use std::time::Duration;
use tokio::time::Instant;

/// Native Browseransicht, in der JavaScript ausgewertet werden kann. Der
/// Rückgabewert ist der vom Skript gelieferte String.
pub(super) trait Browseransicht {
    fn auswerten(&self, skript: &str) -> impl Future<Output = Result<String, String>>;
}

const POLL_INTERVALL: Duration = Duration::from_millis(200);
const MAX_WARTEZEIT_LINK: Duration = Duration::from_secs(10);
const MAX_WARTEZEIT_INHALT: Duration = Duration::from_secs(10);
/// Wartezeit für das Erscheinen mindestens eines Gesetzes-Links auf den
/// Absch-Übersichtsseiten – großzügiger als MAX_WARTEZEIT_LINK, da manche
/// dieser Seiten (z. B. Absch2) deutlich länger zum vollständigen Laden
/// brauchen als ein einzelnes Gesetz.
#[cfg(desktop)]
const MAX_WARTEZEIT_UEBERSICHT: Duration = Duration::from_secs(25);
/// Anzahl aufeinanderfolgender gleicher Textlängen-Messungen, bevor der
/// Inhalt als "fertig gerendert" gilt (siehe warte_bis_inhalt_stabil).
const STABILITAETS_SCHWELLE: u32 = 3;

/// Fehlertext bei ausbleibendem Tab-Link „Aktuelle Gesamtausgabe“. Der
/// Entwicklerlauf ordnet ihn der Fehlerart `tablink-zeitueberschreitung` zu
/// (praefixlauf.ts erkennt „Tab-Link“ und „Zeitüberschreitung“).
pub(crate) const ZEITUEBERSCHREITUNG_TABLINK: &str =
    "Zeitüberschreitung beim Warten auf den Tab-Link.";
const ZEITUEBERSCHREITUNG_GESAMTAUSGABE: &str =
    "Zeitüberschreitung beim Warten auf den Inhalt der Gesamtausgabe.";
const UNVOLLSTAENDIG_GELADEN: &str =
    "Der Inhalt des Landesrecht-Portals wurde nicht vollständig geladen.";
const INHALT_FEHLT: &str = "Der erwartete Inhalt fehlt im Landesrecht-Portal.";
const GESAMTAUSGABE_NICHT_GEOEFFNET: &str =
    "Die aktuelle Gesamtausgabe konnte nicht geöffnet werden.";

/// Sucht den Tab-Link über seinen sichtbaren Text, nicht über eine feste
/// CSS-Klasse – robuster gegenüber kleineren Markup-Änderungen als ein
/// Klassenname wie "docview__tabentry". Reiner DOM-Klick, kein invoke()
/// nötig, daher von der CSP der Fremd-Seite nicht betroffen.
const TABLINK_VORHANDEN_SKRIPT: &str = r#"
(function () {
  var spans = Array.from(document.querySelectorAll('span'));
  var ziel = spans.find(function (s) {
    return s.textContent.trim() === 'Aktuelle Gesamtausgabe';
  });
  return ziel && ziel.closest('a') ? 'true' : 'false';
})();
"#;

const TABLINK_KLICK_SKRIPT: &str = r#"
(function () {
  var spans = Array.from(document.querySelectorAll('span'));
  var ziel = spans.find(function (s) {
    return s.textContent.trim() === 'Aktuelle Gesamtausgabe';
  });
  if (ziel) {
    var link = ziel.closest('a');
    if (link) {
      var bisher = document.querySelector('.docLayoutText');
      window.__lexlataBisherigerGesetzestext = bisher && { element: bisher, text: bisher.textContent };
      // Das Ergebnis der nativen Auswertung muss noch aus diesem Dokument ankommen.
      window.setTimeout(function () { link.click(); }, 0);
      return 'geklickt';
    }
    return 'kein <a> um den span gefunden';
  }
  return 'span verschwunden';
})();
"#;

/// Neuer, nichtleerer Gesetzestext nach dem Klick (nicht der vorherige).
const NEUE_GESAMTAUSGABE_SKRIPT: &str = r#"(function () {
  var ausgabe = document.querySelector('.docLayoutText');
  var bisher = window.__lexlataBisherigerGesetzestext;
  return ausgabe && ausgabe.textContent.trim() &&
    (!bisher || bisher.element !== ausgabe || bisher.text !== ausgabe.textContent) ? 'true' : 'false';
})();"#;

const LAENGEN_SKRIPT: &str = "document.body ? document.body.innerText.length.toString() : '';";
#[cfg(desktop)]
const HTML_SKRIPT: &str = "document.documentElement.outerHTML";
#[cfg(desktop)]
const DATA_JURIS_LINK_VORHANDEN_SKRIPT: &str =
    "document.querySelectorAll('a[data-juris-link]').length > 0 ? 'true' : 'false';";
#[cfg(desktop)]
const PERMALINK_VORHANDEN_SKRIPT: &str =
    "document.querySelector('span[id^=\"permaElgf_\"]') ? 'true' : 'false';";
/// Prüfung und Auslesen im selben Dokument: Ein Seitenwechsel während des
/// Wartens darf kein Portalgerüst als fertiges Ergebnis zurückgeben.
const GEPRUEFTES_GESAMTAUSGABE_SKRIPT: &str =
    "(function () { var inhalt = document.querySelector('.docLayoutText'); \
     return inhalt && inhalt.textContent.trim() ? document.documentElement.outerHTML : ''; })();";

/// Wartet per Polling, bis das übergebene Prüf-Skript im WebView den
/// String "true" zurückgibt (statt einer festen Wartezeit) – reagiert damit
/// sofort, sobald das Merkmal tatsächlich im DOM steht.
async fn warte_bis_vorhanden(
    ansicht: &impl Browseransicht,
    pruef_skript: &str,
    max_wartezeit: Duration,
    zeitueberschreitung: &str,
) -> Result<(), String> {
    let start = Instant::now();
    loop {
        if ansicht.auswerten(pruef_skript).await?.trim() == "true" {
            return Ok(());
        }
        if start.elapsed() >= max_wartezeit {
            return Err(zeitueberschreitung.to_string());
        }
        tokio::time::sleep(POLL_INTERVALL).await;
    }
}

/// Wartet per Polling, bis sich die Textlänge des Inhalts (document.body
/// .innerText.length) über STABILITAETS_SCHWELLE aufeinanderfolgende Messungen
/// nicht mehr ändert – als günstiger Stellvertreter für "fertig gerendert",
/// ohne dass ein site-spezifisches DOM-Merkmal bekannt sein muss. Wird der
/// Inhalt innerhalb der Frist nicht stabil, ist das ein Fehler.
async fn warte_bis_inhalt_stabil(
    ansicht: &impl Browseransicht,
    max_wartezeit: Duration,
) -> Result<(), String> {
    let start = Instant::now();
    let mut letzte_laenge: Option<String> = None;
    let mut gleich_in_folge: u32 = 0;

    loop {
        let laenge = ansicht.auswerten(LAENGEN_SKRIPT).await?;
        if !laenge.is_empty() && Some(&laenge) == letzte_laenge.as_ref() {
            gleich_in_folge += 1;
            if gleich_in_folge >= STABILITAETS_SCHWELLE {
                return Ok(());
            }
        } else {
            gleich_in_folge = 1;
            letzte_laenge = Some(laenge);
        }

        if start.elapsed() >= max_wartezeit {
            return Err(UNVOLLSTAENDIG_GELADEN.into());
        }
        tokio::time::sleep(POLL_INTERVALL).await;
    }
}

/// Liest die aktuelle Gesamtausgabe aus der bereits auf das Gesetz geöffneten
/// Ansicht. `melde` erhält die Schrittnamen der Entwicklerlauf-Diagnose.
/// Der Klick muss gelingen, danach muss ein neuer, nichtleerer `.docLayoutText`
/// erscheinen und die Seite stabil werden; ausgelesen wird nur, wenn
/// `.docLayoutText` im selben Dokument noch Text enthält.
pub(super) async fn gesamtausgabe_auslesen(
    ansicht: &impl Browseransicht,
    melde: impl Fn(&str),
) -> Result<String, String> {
    melde("Warte auf Aktuelle Gesamtausgabe");
    warte_bis_vorhanden(
        ansicht,
        TABLINK_VORHANDEN_SKRIPT,
        MAX_WARTEZEIT_LINK,
        ZEITUEBERSCHREITUNG_TABLINK,
    )
    .await?;

    melde("Gesamtausgabe öffnen");
    if ansicht.auswerten(TABLINK_KLICK_SKRIPT).await? != "geklickt" {
        return Err(GESAMTAUSGABE_NICHT_GEOEFFNET.into());
    }

    melde("Warte auf Gesetzesinhalt");
    warte_bis_vorhanden(
        ansicht,
        NEUE_GESAMTAUSGABE_SKRIPT,
        MAX_WARTEZEIT_INHALT,
        ZEITUEBERSCHREITUNG_GESAMTAUSGABE,
    )
    .await?;

    melde("Warte auf stabilen Seiteninhalt");
    warte_bis_inhalt_stabil(ansicht, MAX_WARTEZEIT_INHALT).await?;

    // Auslesen des gerenderten DOM per nativer JS-Auswertung statt Formular-
    // Submit – siehe Kommentar am Anfang von landesrecht_import.rs.
    melde("Gesetzesinhalt auslesen");
    let html = ansicht.auswerten(GEPRUEFTES_GESAMTAUSGABE_SKRIPT).await?;
    if html.is_empty() {
        return Err(INHALT_FEHLT.into());
    }
    Ok(html)
}

/// Liest eine "Systematische Übersicht"-Seite aus. Die reine Textlängen-
/// Stabilität hat sich bei diesen tabellenlastigen Seiten als zu schwach
/// erwiesen, ein Footer-Check (".footerBs") ebenfalls: der Footer existiert
/// bereits auf der Zwischen-/Startseite (Bürgerservice-Suche), auf der das
/// WebView bei besonders langen Zielseiten (z. B. Absch2) noch hängt.
/// Stattdessen wird auf mindestens ein "a[data-juris-link]"-Element gewartet –
/// das existiert ausschließlich auf der tatsächlichen Dokumentseite.
#[cfg(desktop)]
pub(super) async fn uebersichtsseite_auslesen(
    ansicht: &impl Browseransicht,
) -> Result<String, String> {
    warte_bis_vorhanden(
        ansicht,
        DATA_JURIS_LINK_VORHANDEN_SKRIPT,
        MAX_WARTEZEIT_UEBERSICHT,
        "Zeitüberschreitung beim Warten auf die Gesetzeslinks der Übersichtsseite.",
    )
    .await?;
    warte_bis_inhalt_stabil(ansicht, MAX_WARTEZEIT_INHALT).await?;
    ansicht.auswerten(HTML_SKRIPT).await
}

/// Liest eine Gesetzesdokumentseite aus; der Permalink-Block (Span mit
/// id-Präfix "permaElgf_") steht direkt nach dem Laden im DOM.
#[cfg(desktop)]
pub(super) async fn dokumentseite_auslesen(
    ansicht: &impl Browseransicht,
) -> Result<String, String> {
    warte_bis_vorhanden(
        ansicht,
        PERMALINK_VORHANDEN_SKRIPT,
        MAX_WARTEZEIT_LINK,
        "Zeitüberschreitung beim Warten auf den Permalink der Dokumentseite.",
    )
    .await?;
    warte_bis_inhalt_stabil(ansicht, MAX_WARTEZEIT_INHALT).await?;
    ansicht.auswerten(HTML_SKRIPT).await
}

/// Schließt nach jedem regulären Arbeitsabschluss, einschließlich Fehler/Timeout.
/// Ein Bereinigungsfehler verhindert den Erfolg und ergänzt einen Arbeitsfehler.
pub(super) async fn mit_bereinigung<T, S: Future<Output = Result<(), String>>>(
    arbeit: impl Future<Output = Result<T, String>>,
    schliessen: impl FnOnce() -> S,
) -> Result<T, String> {
    let ergebnis = arbeit.await;
    match (ergebnis, schliessen().await) {
        (ergebnis, Ok(())) => ergebnis,
        (Ok(_), Err(bereinigungsfehler)) => Err(bereinigungsfehler),
        (Err(arbeitsfehler), Err(bereinigungsfehler)) => {
            Err(format!("{arbeitsfehler} Zusätzlich: {bereinigungsfehler}"))
        }
    }
}

#[cfg(test)]
pub(super) mod portalattrappe;

#[cfg(test)]
mod tests {
    use super::portalattrappe::Portalattrappe;
    use super::*;
    use std::cell::Cell;

    async fn lies(portal: &Portalattrappe) -> Result<String, String> {
        gesamtausgabe_auslesen(portal, |_| {}).await
    }

    #[tokio::test(start_paused = true)]
    async fn liefert_den_gerenderten_gesetzestext() {
        let portal = Portalattrappe::fertig();
        assert_eq!(lies(&portal).await.unwrap(), portal.html);
        assert!(portal
            .skripte
            .borrow()
            .contains(&TABLINK_KLICK_SKRIPT.to_string()));
    }

    #[tokio::test(start_paused = true)]
    async fn fehlender_tablink_meldet_die_vom_entwicklerlauf_erkannte_zeitueberschreitung() {
        let portal = Portalattrappe {
            tablink_ab: None,
            ..Portalattrappe::fertig()
        };
        let beginn = Instant::now();
        assert_eq!(
            lies(&portal).await.unwrap_err(),
            ZEITUEBERSCHREITUNG_TABLINK
        );
        // Endliche Frist statt unendlichen Wartens.
        assert!(beginn.elapsed() >= MAX_WARTEZEIT_LINK);
        assert!(beginn.elapsed() < MAX_WARTEZEIT_LINK + POLL_INTERVALL * 2);
        assert!(ZEITUEBERSCHREITUNG_TABLINK.contains("Tab-Link"));
        assert!(ZEITUEBERSCHREITUNG_TABLINK.contains("Zeitüberschreitung"));
    }

    #[tokio::test(start_paused = true)]
    async fn spaeter_erscheinender_tablink_wird_abgewartet() {
        let portal = Portalattrappe {
            tablink_ab: Some(5),
            ..Portalattrappe::fertig()
        };
        assert!(lies(&portal).await.is_ok());
    }

    #[tokio::test(start_paused = true)]
    async fn fehler_der_ansicht_bricht_den_abruf_ab() {
        for skript in [
            TABLINK_KLICK_SKRIPT,
            LAENGEN_SKRIPT,
            GEPRUEFTES_GESAMTAUSGABE_SKRIPT,
        ] {
            let portal = Portalattrappe {
                fehler_bei: Some(skript),
                ..Portalattrappe::fertig()
            };
            let fehler = lies(&portal).await.unwrap_err();
            assert!(fehler.contains("beendet"), "{fehler}");
        }
    }

    #[tokio::test(start_paused = true)]
    async fn fehlgeschlagener_klick_ist_ein_fehler() {
        let portal = Portalattrappe {
            klick_antwort: "span verschwunden",
            ..Portalattrappe::fertig()
        };
        assert_eq!(
            lies(&portal).await.unwrap_err(),
            GESAMTAUSGABE_NICHT_GEOEFFNET
        );
    }

    #[tokio::test(start_paused = true)]
    async fn ausbleibender_neuer_gesetzestext_endet_nach_frist_mit_fehler() {
        let portal = Portalattrappe {
            neuer_inhalt_ab: None,
            ..Portalattrappe::fertig()
        };
        assert_eq!(
            lies(&portal).await.unwrap_err(),
            ZEITUEBERSCHREITUNG_GESAMTAUSGABE
        );
    }

    #[tokio::test(start_paused = true)]
    async fn unstabiler_inhalt_ist_ein_fehler() {
        let portal = Portalattrappe {
            stabile_laenge: None,
            ..Portalattrappe::fertig()
        };
        assert_eq!(lies(&portal).await.unwrap_err(), UNVOLLSTAENDIG_GELADEN);
    }

    #[tokio::test(start_paused = true)]
    async fn leere_seite_gilt_nie_als_stabil() {
        let portal = Portalattrappe {
            stabile_laenge: Some(""),
            ..Portalattrappe::fertig()
        };
        assert_eq!(lies(&portal).await.unwrap_err(), UNVOLLSTAENDIG_GELADEN);
    }

    #[tokio::test(start_paused = true)]
    async fn fehlender_gesetzestext_beim_auslesen_ist_ein_fehler() {
        let portal = Portalattrappe {
            doclayout: false,
            html: "<html><body>Portalgerüst</body></html>",
            ..Portalattrappe::fertig()
        };
        assert_eq!(lies(&portal).await.unwrap_err(), INHALT_FEHLT);
    }

    #[tokio::test(start_paused = true)]
    async fn uebersichts_und_dokumentseite_liefern_das_gerenderte_html() {
        let portal = Portalattrappe::fertig();
        assert_eq!(
            uebersichtsseite_auslesen(&portal).await.unwrap(),
            portal.html
        );
        assert_eq!(dokumentseite_auslesen(&portal).await.unwrap(), portal.html);
    }

    #[tokio::test(start_paused = true)]
    async fn unstabile_uebersichts_und_dokumentseite_ist_ein_fehler() {
        let unruhig = || Portalattrappe {
            stabile_laenge: None,
            ..Portalattrappe::fertig()
        };
        assert_eq!(
            uebersichtsseite_auslesen(&unruhig()).await.unwrap_err(),
            UNVOLLSTAENDIG_GELADEN
        );
        assert_eq!(
            dokumentseite_auslesen(&unruhig()).await.unwrap_err(),
            UNVOLLSTAENDIG_GELADEN
        );
    }

    #[tokio::test]
    async fn erfolg_fehler_und_timeout_schliessen_genau_einmal() {
        for arbeit in [Ok("HTML"), Err("Arbeitsfehler"), Err("Zeitüberschreitung")] {
            let aufrufe = Cell::new(0);
            let ergebnis = mit_bereinigung(async { arbeit.map_err(str::to_string) }, || async {
                aufrufe.set(aufrufe.get() + 1);
                Ok(())
            })
            .await;
            assert_eq!(aufrufe.get(), 1);
            assert_eq!(ergebnis, arbeit.map_err(str::to_string));
        }
    }

    #[tokio::test]
    async fn bereinigungsfehler_verhindert_erfolg_und_erhaelt_arbeitsfehler() {
        let erfolg = mit_bereinigung(async { Ok("HTML") }, || async {
            Err("Schließfehler".into())
        })
        .await;
        assert!(erfolg.unwrap_err().contains("Schließfehler"));
        let fehler = mit_bereinigung(
            async { Err::<(), _>("Ursprünglicher Arbeitsfehler".into()) },
            || async { Err("Schließfehler".into()) },
        )
        .await
        .unwrap_err();
        assert!(fehler.starts_with("Ursprünglicher Arbeitsfehler"));
        assert!(fehler.contains("Schließfehler"));
    }
}
