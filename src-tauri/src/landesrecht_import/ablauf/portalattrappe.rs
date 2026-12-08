// Testattrappe des Landesrecht-Portals für den Abrufablauf (ablauf.rs):
// beantwortet die Skripte des Ablaufs aus einem einstellbaren Portalzustand.
// Genutzt von den Tests in ablauf.rs und mobil.rs.

use std::cell::{Cell, RefCell};

use super::{
    Browseransicht, GEPRUEFTES_GESAMTAUSGABE_SKRIPT, LAENGEN_SKRIPT, NEUE_GESAMTAUSGABE_SKRIPT,
    TABLINK_KLICK_SKRIPT, TABLINK_VORHANDEN_SKRIPT,
};
#[cfg(desktop)]
use super::{DATA_JURIS_LINK_VORHANDEN_SKRIPT, HTML_SKRIPT, PERMALINK_VORHANDEN_SKRIPT};

/// Simulierter Portalzustand; jede Auswertung zählt als eine Abfrage.
pub(crate) struct Portalattrappe {
    pub tablink_ab: Option<u32>,
    pub klick_antwort: &'static str,
    pub neuer_inhalt_ab: Option<u32>,
    /// None: Textlänge ändert sich bei jeder Abfrage.
    pub stabile_laenge: Option<&'static str>,
    /// false: `.docLayoutText` beim geprüften Auslesen leer oder fehlend.
    pub doclayout: bool,
    pub html: &'static str,
    pub fehler_bei: Option<&'static str>,
    pub abfragen: Cell<u32>,
    pub skripte: RefCell<Vec<String>>,
}

impl Portalattrappe {
    pub(crate) fn fertig() -> Self {
        Self {
            tablink_ab: Some(0),
            klick_antwort: "geklickt",
            neuer_inhalt_ab: Some(0),
            stabile_laenge: Some("42"),
            doclayout: true,
            html: "<html><div class=\"docLayoutText\">§ 1</div></html>",
            fehler_bei: None,
            abfragen: Cell::new(0),
            skripte: RefCell::new(Vec::new()),
        }
    }
}

impl Browseransicht for Portalattrappe {
    async fn auswerten(&self, skript: &str) -> Result<String, String> {
        let n = self.abfragen.get();
        self.abfragen.set(n + 1);
        self.skripte.borrow_mut().push(skript.to_string());
        if self.fehler_bei == Some(skript) {
            return Err("Die Browseransicht für Landesrecht wurde beendet.".into());
        }
        let ab = |grenze: Option<u32>| grenze.is_some_and(|g| n >= g).to_string();
        Ok(match skript {
            TABLINK_VORHANDEN_SKRIPT => ab(self.tablink_ab),
            TABLINK_KLICK_SKRIPT => self.klick_antwort.into(),
            NEUE_GESAMTAUSGABE_SKRIPT => ab(self.neuer_inhalt_ab),
            LAENGEN_SKRIPT => self.stabile_laenge.map_or(n.to_string(), str::to_string),
            // Übersichts- und Dokumentseite: Merkmal sofort vorhanden.
            #[cfg(desktop)]
            DATA_JURIS_LINK_VORHANDEN_SKRIPT | PERMALINK_VORHANDEN_SKRIPT => "true".into(),
            #[cfg(desktop)]
            HTML_SKRIPT => self.html.into(),
            GEPRUEFTES_GESAMTAUSGABE_SKRIPT if self.doclayout => self.html.into(),
            GEPRUEFTES_GESAMTAUSGABE_SKRIPT => String::new(),
            _ => panic!("unerwartetes Skript: {skript}"),
        })
    }
}
