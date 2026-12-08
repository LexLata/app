// Öffentliche IPC-Grenze und Besitz der app-internen Arbeitsdateien.
use super::{
    austauschdateien::{Arbeitsdateien, AUSWAHLGRENZE, DOKUMENTGRENZE},
    plattform,
};
use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf, sync::Mutex};
use tauri::{AppHandle, Manager, Runtime, State, Webview};

const BELEGT: &str = "Ein Dateivorgang ist bereits geöffnet.";
const UNBEKANNT: &str = "Der Dateivorgang ist nicht mehr verfügbar.";
const ARBEITSDATEI_FEHLER: &str = "Die Arbeitsdatei konnte nicht verarbeitet werden.";

fn hauptansicht_pruefen<R: Runtime>(webview: &Webview<R>) -> Result<(), String> {
    if webview.label() != "main" {
        return Err("Der Dateivorgang ist nur in der Hauptansicht verfügbar.".into());
    }
    Ok(())
}

#[derive(Default)]
pub(crate) struct Dateiaustausch {
    systemdialog: tokio::sync::Mutex<()>,
    stand: Mutex<Stand>,
}

#[derive(Default)]
struct Stand {
    basis: Option<PathBuf>,
    import: Option<(Arbeitsdateien, usize)>,
    export: Option<(Arbeitsdateien, String)>,
}

impl Stand {
    fn neue_arbeitsdateien<R: Runtime>(
        &mut self,
        app: &AppHandle<R>,
    ) -> Result<Arbeitsdateien, String> {
        if self.basis.is_none() {
            let basis = app
                .path()
                .app_cache_dir()
                .map_err(|_| ARBEITSDATEI_FEHLER)?
                .join("dateiaustausch");
            // Eventuell vom Betriebssystem beendete Vorgänge eines früheren Laufs.
            // Android-Teilfreigaben liegen bewusst in einem anderen Verzeichnis.
            if let Err(fehler) = fs::remove_dir_all(&basis) {
                if fehler.kind() != std::io::ErrorKind::NotFound {
                    return Err(ARBEITSDATEI_FEHLER.into());
                }
            }
            fs::create_dir_all(&basis).map_err(|_| ARBEITSDATEI_FEHLER)?;
            self.basis = Some(basis);
        }
        let basis = self.basis.as_ref().expect("Arbeitsordner");
        fs::create_dir_all(basis).map_err(|_| ARBEITSDATEI_FEHLER)?;
        Arbeitsdateien::anlegen(basis).map_err(|_| ARBEITSDATEI_FEHLER.into())
    }
}

#[derive(Deserialize, Serialize)]
pub(crate) struct Importdatei {
    name: String,
    groesse: u64,
}

#[derive(Deserialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub(super) enum NativeAuswahl {
    Ausgewaehlt { dateien: Vec<Importdatei> },
    Abgebrochen,
    Fehlgeschlagen { fehler: String },
}

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub(crate) enum Importauswahl {
    Ausgewaehlt {
        kennung: String,
        dateien: Vec<Importdatei>,
    },
    Abgebrochen,
    Fehlgeschlagen {
        fehler: String,
    },
}

#[tauri::command]
pub(crate) async fn mobile_importdateien_auswaehlen<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    zustand: State<'_, Dateiaustausch>,
) -> Result<Importauswahl, String> {
    hauptansicht_pruefen(&webview)?;
    let _dialog = zustand.systemdialog.try_lock().map_err(|_| BELEGT)?;
    let arbeitsdateien = {
        let mut stand = zustand.stand.lock().map_err(|_| UNBEKANNT)?;
        if stand.import.is_some() {
            return Err(BELEGT.into());
        }
        stand.neue_arbeitsdateien(&app)?
    };
    let antwort = plattform::ausfuehren(
        &webview,
        "auswaehlen",
        serde_json::json!({
            "ordner": arbeitsdateien.pfad(),
            "dokumentgrenze": DOKUMENTGRENZE,
            "auswahlgrenze": AUSWAHLGRENZE,
        }),
    )
    .await;
    match antwort {
        Ok(NativeAuswahl::Ausgewaehlt { dateien }) => {
            let kennung = arbeitsdateien.kennung().to_owned();
            zustand.stand.lock().map_err(|_| UNBEKANNT)?.import =
                Some((arbeitsdateien, dateien.len()));
            Ok(Importauswahl::Ausgewaehlt { kennung, dateien })
        }
        Ok(NativeAuswahl::Abgebrochen) => Ok(Importauswahl::Abgebrochen),
        Ok(NativeAuswahl::Fehlgeschlagen { fehler }) | Err(fehler) => {
            Ok(Importauswahl::Fehlgeschlagen { fehler })
        }
    }
}

#[tauri::command]
pub(crate) fn mobile_importdatei_lesen<R: Runtime>(
    webview: Webview<R>,
    zustand: State<'_, Dateiaustausch>,
    kennung: String,
    nummer: usize,
    offset: u64,
    laenge: usize,
) -> Result<Vec<u8>, String> {
    hauptansicht_pruefen(&webview)?;
    let stand = zustand.stand.lock().map_err(|_| UNBEKANNT)?;
    let (dateien, anzahl) = stand
        .import
        .as_ref()
        .filter(|(dateien, _)| dateien.kennung() == kennung)
        .ok_or(UNBEKANNT)?;
    dateien
        .abschnitt_lesen(nummer, *anzahl, offset, laenge)
        .map_err(|_| ARBEITSDATEI_FEHLER.into())
}

#[tauri::command]
pub(crate) fn mobile_importdateien_freigeben<R: Runtime>(
    webview: Webview<R>,
    zustand: State<'_, Dateiaustausch>,
    kennung: String,
) -> Result<(), String> {
    hauptansicht_pruefen(&webview)?;
    let mut stand = zustand.stand.lock().map_err(|_| UNBEKANNT)?;
    if stand
        .import
        .as_ref()
        .is_some_and(|(dateien, _)| dateien.kennung() == kennung)
    {
        if let Some((dateien, _)) = stand.import.take() {
            dateien.freigeben().map_err(|fehler| fehler.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
pub(crate) async fn mobiler_export_beginnen<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    zustand: State<'_, Dateiaustausch>,
    name: String,
) -> Result<String, String> {
    hauptansicht_pruefen(&webview)?;
    let mut stand = zustand.stand.lock().map_err(|_| UNBEKANNT)?;
    if stand.export.is_some() {
        return Err(BELEGT.into());
    }
    let arbeitsdateien = stand.neue_arbeitsdateien(&app)?;
    arbeitsdateien
        .export_anlegen(&name)
        .map_err(|_| ARBEITSDATEI_FEHLER)?;
    let kennung = arbeitsdateien.kennung().to_owned();
    stand.export = Some((arbeitsdateien, name));
    Ok(kennung)
}

#[tauri::command]
pub(crate) fn mobiler_export_schreiben<R: Runtime>(
    webview: Webview<R>,
    zustand: State<'_, Dateiaustausch>,
    kennung: String,
    daten: Vec<u8>,
) -> Result<(), String> {
    hauptansicht_pruefen(&webview)?;
    let mut stand = zustand.stand.lock().map_err(|_| UNBEKANNT)?;
    let (dateien, name) = stand
        .export
        .as_ref()
        .filter(|(dateien, _)| dateien.kennung() == kennung)
        .ok_or(UNBEKANNT)?;
    if dateien.export_ergaenzen(name, &daten).is_err() {
        stand.export.take();
        return Err(ARBEITSDATEI_FEHLER.into());
    }
    Ok(())
}

#[tauri::command]
pub(crate) fn mobiler_export_verwerfen<R: Runtime>(
    webview: Webview<R>,
    zustand: State<'_, Dateiaustausch>,
    kennung: String,
) -> Result<(), String> {
    hauptansicht_pruefen(&webview)?;
    let mut stand = zustand.stand.lock().map_err(|_| UNBEKANNT)?;
    if stand
        .export
        .as_ref()
        .is_some_and(|(dateien, _)| dateien.kennung() == kennung)
    {
        stand.export.take();
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Exportziel {
    Speichern,
    Teilen,
}

#[derive(Deserialize, Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub(crate) enum Exportergebnis {
    Gespeichert,
    Uebergeben,
    Abgebrochen,
    Fehlgeschlagen { fehler: String },
}

#[tauri::command]
pub(crate) async fn mobiler_export_ausgeben<R: Runtime>(
    webview: Webview<R>,
    zustand: State<'_, Dateiaustausch>,
    kennung: String,
    ziel: Exportziel,
) -> Result<Exportergebnis, String> {
    hauptansicht_pruefen(&webview)?;
    let _dialog = zustand.systemdialog.try_lock().map_err(|_| BELEGT)?;
    let (dateien, name) = {
        let mut stand = zustand.stand.lock().map_err(|_| UNBEKANNT)?;
        if stand
            .export
            .as_ref()
            .is_none_or(|(dateien, _)| dateien.kennung() != kennung)
        {
            return Err(UNBEKANNT.into());
        }
        stand.export.take().ok_or(UNBEKANNT)?
    };
    let befehl = match ziel {
        Exportziel::Speichern => "speichern",
        Exportziel::Teilen => "teilen",
    };
    let antwort = plattform::ausfuehren(
        &webview,
        befehl,
        serde_json::json!({ "datei": dateien.pfad().join(name) }),
    )
    .await;
    // Arbeitsdateien bleiben bis zur nativen Rückmeldung im Besitz dieses Aufrufs.
    Ok(antwort.unwrap_or_else(|fehler| Exportergebnis::Fehlgeschlagen { fehler }))
}

#[cfg(all(test, not(mobile)))]
#[path = "dateiaustausch_vertrag_tests.rs"]
mod tests;
