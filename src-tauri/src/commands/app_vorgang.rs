// Fensterübergreifende Sperren für Indexabruf und automatische Voll-Läufe.
use std::sync::{Arc, Mutex, MutexGuard};
use tauri::{Manager, State, Window};
use tokio::sync::watch;

#[derive(Clone, Copy, PartialEq, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Bereich {
    Datenbankindex,
    VollLauf,
}

#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum IndexAbrufFehler {
    Abbruch,
    Abruf { meldung: String },
    Http { status: u16 },
    Version { meldung: String },
    Ungueltig { meldung: String },
    Speichern { meldung: String },
}

pub type IndexErgebnis = Result<String, IndexAbrufFehler>;

#[derive(Debug, serde::Serialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Beginn {
    Erworben { token: String },
    Belegt,
    Index { ergebnis: IndexErgebnis },
}

type ErgebnisEmpfaenger = watch::Receiver<Option<Arc<IndexErgebnis>>>;

struct Halter {
    sitzung: u64,
    token: String,
    schreibend: bool,
    ergebnis: watch::Sender<Option<Arc<IndexErgebnis>>>,
}

#[derive(Default)]
struct Zustand {
    nummer: u64,
    index: Option<Halter>,
    voll_lauf: Option<Halter>,
}

impl Zustand {
    fn halter(&mut self, bereich: Bereich) -> &mut Option<Halter> {
        match bereich {
            Bereich::Datenbankindex => &mut self.index,
            Bereich::VollLauf => &mut self.voll_lauf,
        }
    }

    fn beginnen(
        &mut self,
        sitzung: u64,
        bereich: Bereich,
    ) -> Result<Result<Beginn, ErgebnisEmpfaenger>, String> {
        if let Some(halter) = self.halter(bereich) {
            return Ok(match bereich {
                Bereich::Datenbankindex => Err(halter.ergebnis.subscribe()),
                Bereich::VollLauf => Ok(Beginn::Belegt),
            });
        }
        self.nummer = self
            .nummer
            .checked_add(1)
            .ok_or("Sperrtoken-Zähler erschöpft.")?;
        let token = self.nummer.to_string();
        *self.halter(bereich) = Some(Halter {
            sitzung,
            token: token.clone(),
            schreibend: false,
            ergebnis: watch::channel(None).0,
        });
        Ok(Ok(Beginn::Erworben { token }))
    }

    fn beginne_abschluss(
        &mut self,
        sitzung: u64,
        bereich: Bereich,
        token: &str,
    ) -> Result<(), String> {
        let halter = self
            .halter(bereich)
            .as_mut()
            .filter(|h| h.sitzung == sitzung && h.token == token && !h.schreibend)
            .ok_or("Sperrtoken ist nicht mehr gültig oder gehört einem anderen Fenster.")?;
        // Fenster können dem Indexabruf weiterhin beitreten, während die Datei geschrieben wird.
        halter.schreibend = true;
        Ok(())
    }

    fn veroeffentliche_abschluss(
        &mut self,
        bereich: Bereich,
        ergebnis: Option<Arc<IndexErgebnis>>,
    ) {
        if let Some(halter) = self.halter(bereich).take() {
            if let Some(ergebnis) = ergebnis {
                halter.ergebnis.send_replace(Some(ergebnis));
            }
        }
    }

    fn schliessen(&mut self, sitzung: u64) {
        for platz in [&mut self.index, &mut self.voll_lauf] {
            if platz
                .as_ref()
                .is_some_and(|h| h.sitzung == sitzung && !h.schreibend)
            {
                if let Some(halter) = platz.take() {
                    halter
                        .ergebnis
                        .send_replace(Some(Arc::new(Err(IndexAbrufFehler::Abbruch))));
                }
            }
        }
    }
}

#[derive(Default)]
pub struct AppVorgaenge(Mutex<Zustand>);

impl AppVorgaenge {
    fn zustand(&self) -> Result<MutexGuard<'_, Zustand>, String> {
        self.0
            .lock()
            .map_err(|_| "App-Vorgangssperre ist defekt.".into())
    }
}

pub fn fenster_zerstoert<R: tauri::Runtime>(window: &Window<R>) {
    let aufraeumen = || -> Result<(), String> {
        let sitzung = super::datei_sperre::fenster_sitzung(window)?;
        window
            .state::<AppVorgaenge>()
            .zustand()?
            .schliessen(sitzung);
        Ok(())
    };
    if let Err(fehler) = aufraeumen() {
        eprintln!("App-Vorgänge beim Fensterschließen: {fehler}");
    }
}

#[tauri::command]
pub async fn app_vorgang_beginnen(
    window: Window,
    vorgaenge: State<'_, AppVorgaenge>,
    dateisperren: State<'_, super::DateiSperren>,
    bereich: Bereich,
) -> Result<Beginn, String> {
    let sitzung = super::datei_sperre::fenster_sitzung(&window)?;
    let beginn = {
        let mut zustand = vorgaenge.zustand()?;
        dateisperren.pruefe_offene_sitzung(sitzung)?;
        zustand.beginnen(sitzung, bereich)?
    };
    match beginn {
        Ok(beginn) => Ok(beginn),
        Err(mut empfaenger) => {
            empfaenger.changed().await.map_err(|e| e.to_string())?;
            let ergebnis = empfaenger
                .borrow()
                .as_ref()
                .ok_or("Indexabruf ohne Ergebnis beendet.")?
                .as_ref()
                .clone();
            Ok(Beginn::Index { ergebnis })
        }
    }
}

#[tauri::command]
pub async fn app_vorgang_abschliessen(
    window: Window,
    bereich: Bereich,
    token: String,
    index: Option<IndexErgebnis>,
) -> Result<Option<IndexErgebnis>, String> {
    let sitzung = super::datei_sperre::fenster_sitzung(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        let vorgaenge = window.state::<AppVorgaenge>();
        {
            let mut zustand = vorgaenge.zustand()?;
            window
                .state::<super::DateiSperren>()
                .pruefe_offene_sitzung(sitzung)?;
            zustand.beginne_abschluss(sitzung, bereich, &token)?;
        }
        let ergebnis = (bereich == Bereich::Datenbankindex).then(|| {
            Arc::new(
                index
                    .unwrap_or(Err(IndexAbrufFehler::Abbruch))
                    .and_then(|xml| {
                        super::datei_io::datenbankindex::speichere_datenbankindex(
                            window.app_handle(),
                            &xml,
                        )
                        .map_err(|meldung| IndexAbrufFehler::Speichern { meldung })?;
                        Ok(xml)
                    }),
            )
        });
        vorgaenge
            .zustand()?
            .veroeffentliche_abschluss(bereich, ergebnis.clone());
        Ok(ergebnis.map(|e| e.as_ref().clone()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn erwerbe(zustand: &mut Zustand, sitzung: u64, bereich: Bereich) -> String {
        match zustand.beginnen(sitzung, bereich).unwrap().unwrap() {
            Beginn::Erworben { token } => token,
            _ => panic!("Eigene Sperre erwartet."),
        }
    }

    #[tokio::test]
    async fn wartende_teilen_unveraenderten_erfolg_oder_fehlschlag() {
        let mut zustand = Zustand::default();
        for ergebnis in [
            Ok("<datenbankindex />".to_string()),
            Ok("<datenbankindex />".to_string()),
            Err(IndexAbrufFehler::Http { status: 503 }),
        ] {
            let bereich = Bereich::Datenbankindex;
            let token = erwerbe(&mut zustand, 1, bereich);
            let mut vorher = zustand.beginnen(2, bereich).unwrap().unwrap_err();
            assert!(zustand.beginne_abschluss(2, bereich, &token).is_err());
            zustand.beginne_abschluss(1, bereich, &token).unwrap();
            let mut beim_schreiben = zustand.beginnen(3, bereich).unwrap().unwrap_err();
            zustand.veroeffentliche_abschluss(bereich, Some(Arc::new(ergebnis.clone())));
            for empfaenger in [&mut vorher, &mut beim_schreiben] {
                empfaenger.changed().await.unwrap();
                assert_eq!(empfaenger.borrow().as_deref(), Some(&ergebnis));
            }
        }
    }

    #[tokio::test]
    async fn fensterschliessung_beendet_den_abruf_und_respektiert_begonnene_schreiboperation() {
        let mut zustand = Zustand::default();
        let bereich = Bereich::Datenbankindex;
        let alt = erwerbe(&mut zustand, 1, bereich);
        let mut wartend = zustand.beginnen(2, bereich).unwrap().unwrap_err();
        zustand.schliessen(1);
        wartend.changed().await.unwrap();
        assert_eq!(
            wartend.borrow().as_deref(),
            Some(&Err(IndexAbrufFehler::Abbruch))
        );

        let token = erwerbe(&mut zustand, 2, bereich);
        assert!(zustand.beginne_abschluss(1, bereich, &alt).is_err());
        zustand.beginne_abschluss(2, bereich, &token).unwrap();
        zustand.schliessen(2);
        let mut wartend = zustand.beginnen(3, bereich).unwrap().unwrap_err();
        zustand.veroeffentliche_abschluss(bereich, Some(Arc::new(Ok("XML".into()))));
        wartend.changed().await.unwrap();
        assert_eq!(wartend.borrow().as_deref(), Some(&Ok("XML".into())));
        erwerbe(&mut zustand, 3, bereich);
    }

    #[test]
    fn voll_lauf_ist_eigenstaendig_und_wird_freigegeben() {
        let mut zustand = Zustand::default();
        erwerbe(&mut zustand, 1, Bereich::Datenbankindex);
        let bereich = Bereich::VollLauf;
        let token = erwerbe(&mut zustand, 1, bereich);
        assert!(matches!(
            zustand.beginnen(2, bereich),
            Ok(Ok(Beginn::Belegt))
        ));
        zustand.beginne_abschluss(1, bereich, &token).unwrap();
        zustand.veroeffentliche_abschluss(bereich, None);
        erwerbe(&mut zustand, 2, bereich);
        zustand.schliessen(2);
        erwerbe(&mut zustand, 1, bereich);
    }
}
