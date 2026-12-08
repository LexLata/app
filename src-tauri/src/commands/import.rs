// Koordiniert Import und Aktualisierung appweit einschließlich der Sperre je Gesetz.
use std::collections::{BTreeMap, HashMap};
use std::sync::Mutex;

#[derive(Clone, Debug, serde::Deserialize, PartialEq, Eq)]
#[serde(tag = "art", rename_all = "camelCase")]
pub enum ManuellerImportVorgang {
    ImportOderReparatur,
    Einzelaktualisierung {
        #[serde(rename = "gesetzesreferenzSchluessel")]
        gesetzesreferenz_schluessel: String,
    },
    Sammelaktualisierung,
}

#[derive(Debug, serde::Deserialize, PartialEq, Eq)]
#[serde(untagged)]
pub enum Vorgangsart {
    Manuell(ManuellerImportVorgang),
    Automatisch(AutomatischerImportVorgang),
}

#[derive(Debug, serde::Deserialize, PartialEq, Eq)]
#[serde(tag = "art", rename_all = "camelCase")]
pub enum AutomatischerImportVorgang {
    Automatisch,
}

struct Vorgang {
    art: Vorgangsart,
    webview: String,
}

struct Sitzung {
    webview: String,
    // Erledigte, abgelehnte und zurückgenommene Nummern bleiben bis Prozessende
    // ungültig. Aufeinanderfolgende Nummern belegen gemeinsam einen Eintrag.
    erledigt: BTreeMap<u32, u32>,
}

impl Sitzung {
    fn ist_erledigt(&self, nummer: u32) -> bool {
        self.erledigt
            .range(..=nummer)
            .next_back()
            .is_some_and(|(_, ende)| *ende >= nummer)
    }

    fn erledigen(&mut self, nummer: u32) {
        if self.ist_erledigt(nummer) {
            return;
        }
        let mut anfang = nummer;
        let mut ende = nummer;
        if let Some((&start, &schluss)) = self.erledigt.range(..nummer).next_back() {
            if schluss + 1 == nummer {
                anfang = start;
                self.erledigt.remove(&start);
            }
        }
        if let Some(folgende) = nummer.checked_add(1) {
            if let Some(schluss) = self.erledigt.remove(&folgende) {
                ende = schluss;
            }
        }
        self.erledigt.insert(anfang, ende);
    }
}

#[derive(Default)]
struct Sitzungen(HashMap<String, Sitzung>);

impl Sitzungen {
    fn sitzung(&mut self, name: &str, webview: &str) -> &mut Sitzung {
        self.0.entry(name.into()).or_insert_with(|| Sitzung {
            webview: webview.into(),
            erledigt: BTreeMap::new(),
        })
    }
}

#[derive(Default)]
struct Vorgangsbestand {
    aktiv: HashMap<String, Vorgang>,
    sitzungen: Sitzungen,
}

#[derive(Default)]
pub struct ImportAktualisierungVorgaenge(Mutex<Vorgangsbestand>);

fn zerlege_kennung(kennung: &str) -> Option<(&str, u32)> {
    let (sitzung, zahl) = kennung.split_once(':')?;
    let nummer = zahl.parse::<u32>().ok()?;
    (sitzung.len() == 36 && nummer > 0 && zahl == nummer.to_string()).then_some((sitzung, nummer))
}

impl Vorgangsbestand {
    fn darf_starten(&self, art: &Vorgangsart) -> bool {
        use ManuellerImportVorgang::*;
        use Vorgangsart::*;
        match art {
            Automatisch(_) => self.aktiv.is_empty(),
            Manuell(ImportOderReparatur) => true,
            Manuell(Sammelaktualisierung) => self
                .aktiv
                .values()
                .all(|v| matches!(&v.art, Manuell(ImportOderReparatur))),
            Manuell(Einzelaktualisierung {
                gesetzesreferenz_schluessel,
            }) => self.aktiv.values().all(|v| match &v.art {
                Manuell(ImportOderReparatur) => true,
                Manuell(Einzelaktualisierung {
                    gesetzesreferenz_schluessel: belegt,
                }) => belegt != gesetzesreferenz_schluessel,
                Manuell(Sammelaktualisierung) | Automatisch(_) => false,
            }),
        }
    }
}

impl ImportAktualisierungVorgaenge {
    fn starten(&self, kennung: String, art: Vorgangsart, webview: &str) -> Option<String> {
        let (name, nummer) = zerlege_kennung(&kennung)?;
        let mut bestand = crate::sperren::sperren(&self.0);
        let sitzung = bestand.sitzungen.sitzung(name, webview);
        if sitzung.webview != webview || sitzung.ist_erledigt(nummer) {
            return None;
        }
        if let Some(vorgang) = bestand.aktiv.get(&kennung) {
            return (vorgang.art == art && vorgang.webview == webview).then_some(kennung);
        }
        if !bestand.darf_starten(&art) {
            bestand.sitzungen.sitzung(name, webview).erledigen(nummer);
            return None;
        }
        bestand.aktiv.insert(
            kennung.clone(),
            Vorgang {
                art,
                webview: webview.into(),
            },
        );
        Some(kennung)
    }

    fn beenden(&self, kennung: &str, art: Vorgangsart, webview: &str) {
        let Some((name, nummer)) = zerlege_kennung(kennung) else {
            return;
        };
        let mut bestand = crate::sperren::sperren(&self.0);
        if bestand.sitzungen.sitzung(name, webview).webview != webview
            || bestand
                .aktiv
                .get(kennung)
                .is_some_and(|v| v.webview != webview || v.art != art)
        {
            return;
        }
        bestand.aktiv.remove(kennung);
        bestand.sitzungen.sitzung(name, webview).erledigen(nummer);
    }
}

/// Prüft und registriert einen manuellen Vorgang atomar.
#[tauri::command]
pub fn import_aktualisierung_starten<R: tauri::Runtime>(
    state: tauri::State<ImportAktualisierungVorgaenge>,
    webview: tauri::Webview<R>,
    vorgangskennung: String,
    vorgang: ManuellerImportVorgang,
) -> Option<String> {
    state.starten(
        vorgangskennung,
        Vorgangsart::Manuell(vorgang),
        webview.label(),
    )
}

/// Automatik startet nur bei freiem Vorgangsbestand.
#[tauri::command]
pub fn import_aktualisierung_automatisch_starten<R: tauri::Runtime>(
    state: tauri::State<ImportAktualisierungVorgaenge>,
    webview: tauri::Webview<R>,
    vorgangskennung: String,
) -> Option<String> {
    state.starten(
        vorgangskennung,
        Vorgangsart::Automatisch(AutomatischerImportVorgang::Automatisch),
        webview.label(),
    )
}

/// Beendet fachlich abgeschlossene oder zieht unbestätigte Starts zurück.
/// WebView, Kennung und Vorgangsart einschließlich Gesetzesreferenz müssen zusammenpassen.
#[tauri::command]
pub fn import_aktualisierung_beenden<R: tauri::Runtime>(
    state: tauri::State<ImportAktualisierungVorgaenge>,
    webview: tauri::Webview<R>,
    vorgangskennung: String,
    vorgang: Vorgangsart,
) {
    state.beenden(&vorgangskennung, vorgang, webview.label());
}

// ---------------------------------------------------------------------------
// Gesetzesvorgangssperre pro vollständiger Referenz
// ---------------------------------------------------------------------------
//
#[derive(Default)]
struct Gesetzessperren {
    // Besitznachweis → Gesetzesreferenz. Nur laufende Vorgänge belegen einen Eintrag.
    aktiv: HashMap<String, String>,
    sitzungen: Sitzungen,
}

/// Appweite Sperre pro kanonischer Gesetzesreferenz.
#[derive(Default)]
pub struct GesetzVorgangsSperre(Mutex<Gesetzessperren>);

impl GesetzVorgangsSperre {
    fn versuche_zu_erhalten(&self, schluessel: &str, besitznachweis: &str, webview: &str) -> bool {
        let Some((name, nummer)) = zerlege_kennung(besitznachweis) else {
            return false;
        };
        let mut sperren = crate::sperren::sperren(&self.0);
        let sitzung = sperren.sitzungen.sitzung(name, webview);
        if sitzung.webview != webview || sitzung.ist_erledigt(nummer) {
            return false;
        }
        if let Some(belegt) = sperren.aktiv.get(besitznachweis) {
            return belegt == schluessel;
        }
        if sperren.aktiv.values().any(|belegt| belegt == schluessel) {
            sperren.sitzungen.sitzung(name, webview).erledigen(nummer);
            return false;
        }
        sperren
            .aktiv
            .insert(besitznachweis.into(), schluessel.into());
        true
    }

    fn freigeben(&self, schluessel: &str, besitznachweis: &str, webview: &str) {
        let Some((name, nummer)) = zerlege_kennung(besitznachweis) else {
            return;
        };
        let mut sperren = crate::sperren::sperren(&self.0);
        if sperren.sitzungen.sitzung(name, webview).webview != webview
            || sperren
                .aktiv
                .get(besitznachweis)
                .is_some_and(|belegt| belegt != schluessel)
        {
            return;
        }
        sperren.aktiv.remove(besitznachweis);
        // Gilt auch, wenn die Erwerbsanfrage erst nach der Rücknahme eintrifft.
        sperren.sitzungen.sitzung(name, webview).erledigen(nummer);
    }
}

/// Bestätigt einen wiederholten Erwerbsversuch desselben Besitzers.
#[tauri::command]
pub fn gesetz_vorgangs_sperre_versuchen_zu_erhalten<R: tauri::Runtime>(
    state: tauri::State<GesetzVorgangsSperre>,
    webview: tauri::Webview<R>,
    gesetzesreferenz_schluessel: String,
    besitznachweis: String,
) -> bool {
    state.versuche_zu_erhalten(
        &gesetzesreferenz_schluessel,
        &besitznachweis,
        webview.label(),
    )
}

/// Gibt die Sperre frei oder nimmt einen noch unbestätigten Erwerb zurück.
#[tauri::command]
pub fn gesetz_vorgangs_sperre_freigeben<R: tauri::Runtime>(
    state: tauri::State<GesetzVorgangsSperre>,
    webview: tauri::Webview<R>,
    gesetzesreferenz_schluessel: String,
    besitznachweis: String,
) {
    state.freigeben(
        &gesetzesreferenz_schluessel,
        &besitznachweis,
        webview.label(),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gesetzesvorgang_sperrt_nur_seine_referenz_und_nur_besitzer_gibt_frei() {
        let sperre = GesetzVorgangsSperre::default();
        let bund = r#"["de-bund","bgb"]"#;
        let land = r#"["de-bw","bgb"]"#;
        let inhaber = kennung(1, 1);
        assert!(sperre.versuche_zu_erhalten(bund, &inhaber, "hauptfenster-1"));
        assert!(sperre.versuche_zu_erhalten(land, &kennung(2, 1), "hauptfenster-2"));
        assert!(!sperre.versuche_zu_erhalten(bund, &inhaber, "hauptfenster-2"));
        sperre.freigeben(bund, &inhaber, "hauptfenster-2");
        sperre.freigeben(land, &inhaber, "hauptfenster-1");
        assert!(sperre.versuche_zu_erhalten(bund, &inhaber, "hauptfenster-1"));
        assert!(!sperre.versuche_zu_erhalten(land, &inhaber, "hauptfenster-1"));
        assert!(!sperre.versuche_zu_erhalten(bund, &kennung(2, 2), "hauptfenster-2"));
        sperre.freigeben(bund, &inhaber, "hauptfenster-1");
        let nachfolger = kennung(2, 3);
        assert!(sperre.versuche_zu_erhalten(bund, &nachfolger, "hauptfenster-2"));
        sperre.freigeben(bund, &inhaber, "hauptfenster-1");
        assert!(!sperre.versuche_zu_erhalten(bund, &kennung(1, 2), "hauptfenster-1"));
    }

    #[test]
    fn gesetzessperre_bestaetigt_wiederholung_bis_zur_freigabe() {
        let sperre = GesetzVorgangsSperre::default();
        let bund = r#"["de-bund","bgb"]"#;
        let inhaber = kennung(1, 1);
        assert!(sperre.versuche_zu_erhalten(bund, &inhaber, "hauptfenster-1"));
        let abgelehnt = kennung(1, 2);
        assert!(!sperre.versuche_zu_erhalten(bund, &abgelehnt, "hauptfenster-1"));
        assert!(sperre.versuche_zu_erhalten(bund, &inhaber, "hauptfenster-1"));
        sperre.freigeben(bund, &inhaber, "hauptfenster-1");
        assert!(!sperre.versuche_zu_erhalten(bund, &inhaber, "hauptfenster-1"));
        assert!(!sperre.versuche_zu_erhalten(bund, &abgelehnt, "hauptfenster-1"));
        assert!(sperre.versuche_zu_erhalten(bund, &kennung(1, 3), "hauptfenster-1"));
    }

    #[test]
    fn gesetzessperre_weist_verspaeteten_erwerb_nach_ruecknahme_ab() {
        let sperre = GesetzVorgangsSperre::default();
        let bund = r#"["de-bund","bgb"]"#;
        let zurueckgenommen = kennung(1, 1);
        sperre.freigeben(bund, &zurueckgenommen, "hauptfenster-1");
        assert!(!sperre.versuche_zu_erhalten(bund, &zurueckgenommen, "hauptfenster-1"));
        assert!(sperre.versuche_zu_erhalten(bund, &kennung(1, 2), "hauptfenster-1"));
    }

    fn einzel(referenz: &str) -> Vorgangsart {
        Vorgangsart::Manuell(ManuellerImportVorgang::Einzelaktualisierung {
            gesetzesreferenz_schluessel: referenz.into(),
        })
    }

    fn automatisch() -> Vorgangsart {
        Vorgangsart::Automatisch(AutomatischerImportVorgang::Automatisch)
    }

    fn kennung(sitzung: u32, nummer: u32) -> String {
        format!("00000000-0000-0000-0000-{sitzung:012}:{nummer}")
    }

    #[test]
    fn startregeln_gelten_appweit_fuer_alle_kombinationen() {
        let arten = || {
            [
                Vorgangsart::Manuell(ManuellerImportVorgang::ImportOderReparatur),
                einzel(r#"["de-bund","bgb"]"#),
                einzel(r#"["de-bw","bgb"]"#),
                Vorgangsart::Manuell(ManuellerImportVorgang::Sammelaktualisierung),
                automatisch(),
            ]
        };
        let erwartet = [
            [true, true, true, true, false],
            [true, false, true, false, false],
            [true, true, false, false, false],
            [true, false, false, false, false],
            [true, false, false, false, false],
        ];
        for (laufend, ergebnisse) in erwartet.into_iter().enumerate() {
            for ((zweiter, frei), erster) in
                arten()
                    .into_iter()
                    .zip(ergebnisse)
                    .zip(std::iter::repeat_with(|| {
                        arten().into_iter().nth(laufend).unwrap()
                    }))
            {
                let vorgaenge = ImportAktualisierungVorgaenge::default();
                assert!(vorgaenge
                    .starten(kennung(1, 1), erster, "fenster-a")
                    .is_some());
                assert_eq!(
                    vorgaenge
                        .starten(kennung(2, 1), zweiter, "fenster-b")
                        .is_some(),
                    frei
                );
            }
        }
    }

    #[test]
    fn wiederholter_start_bleibt_idempotent_auch_nach_abschluss() {
        let vorgaenge = ImportAktualisierungVorgaenge::default();
        let erste = kennung(1, 1);
        assert!(vorgaenge
            .starten(erste.clone(), einzel("bgb"), "a")
            .is_some());
        assert_eq!(
            vorgaenge.starten(erste.clone(), einzel("bgb"), "a"),
            Some(erste.clone())
        );
        assert!(vorgaenge
            .starten(erste.clone(), einzel("bgb"), "b")
            .is_none());
        assert!(vorgaenge
            .starten(erste.clone(), einzel("gg"), "a")
            .is_none());

        vorgaenge.beenden(&erste, einzel("bgb"), "b");
        vorgaenge.beenden(&erste, einzel("gg"), "a");
        assert!(vorgaenge
            .starten(kennung(2, 1), automatisch(), "b")
            .is_none());
        vorgaenge.beenden(&erste, einzel("bgb"), "a");
        assert!(vorgaenge
            .starten(erste.clone(), einzel("bgb"), "a")
            .is_none());
        assert!(vorgaenge
            .starten(kennung(2, 2), automatisch(), "b")
            .is_some());
    }

    #[test]
    fn ruecknahme_sperrt_verspaetete_anfragen_und_fasst_erledigte_nummern_zusammen() {
        let vorgaenge = ImportAktualisierungVorgaenge::default();
        for nummer in [3, 5, 4, 1, 2, 3] {
            vorgaenge.beenden(&kennung(1, nummer), automatisch(), "a");
        }
        for nummer in 1..=5 {
            assert!(vorgaenge
                .starten(kennung(1, nummer), automatisch(), "a")
                .is_none());
        }
        {
            let bestand = vorgaenge.0.lock().unwrap();
            let sitzung = bestand.sitzungen.0.values().next().unwrap();
            assert_eq!(sitzung.erledigt, BTreeMap::from([(1, 5)]));
        }
        assert!(vorgaenge
            .starten(kennung(1, 6), automatisch(), "a")
            .is_some());
    }

    #[test]
    fn konkurrierende_automatische_starts_registrieren_genau_einen_vorgang() {
        use std::sync::{Arc, Barrier};
        let vorgaenge = Arc::new(ImportAktualisierungVorgaenge::default());
        let barriere = Arc::new(Barrier::new(2));
        let threads: Vec<_> = (0..2)
            .map(|nummer| {
                let vorgaenge = Arc::clone(&vorgaenge);
                let barriere = Arc::clone(&barriere);
                std::thread::spawn(move || {
                    barriere.wait();
                    vorgaenge
                        .starten(kennung(nummer, 1), automatisch(), &nummer.to_string())
                        .is_some()
                })
            })
            .collect();
        assert_eq!(
            threads
                .into_iter()
                .map(|t| t.join().unwrap())
                .filter(|b| *b)
                .count(),
            1
        );
    }
}
