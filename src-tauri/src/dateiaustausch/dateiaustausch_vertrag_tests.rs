// Prüft reale Tauri-Befehle mit einem kontrollierten externen Systemdialog.
use super::*;
use crate::dateiaustausch::plattform::TestSystemdialog;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicUsize, Ordering};
use tauri::{test::MockRuntime, App, WebviewWindow, WebviewWindowBuilder};

fn testapp(
    basis: &std::path::Path,
    systemdialog: impl Fn(&str, Value) -> Value + Send + Sync + 'static,
) -> App<MockRuntime> {
    tauri::test::mock_builder()
        .manage(Dateiaustausch {
            stand: Mutex::new(Stand {
                basis: Some(basis.to_owned()),
                ..Stand::default()
            }),
            ..Dateiaustausch::default()
        })
        .manage(TestSystemdialog(Box::new(systemdialog)))
        .invoke_handler(tauri::generate_handler![
            mobile_importdateien_auswaehlen,
            mobile_importdatei_lesen,
            mobile_importdateien_freigeben,
            mobiler_export_beginnen,
            mobiler_export_schreiben,
            mobiler_export_verwerfen,
            mobiler_export_ausgeben,
        ])
        .build(tauri::test::mock_context(tauri::test::noop_assets()))
        .unwrap()
}

fn fenster(app: &App<MockRuntime>, label: &str) -> WebviewWindow<MockRuntime> {
    WebviewWindowBuilder::new(app, label, Default::default())
        .build()
        .unwrap()
}

fn ipc(fenster: &WebviewWindow<MockRuntime>, befehl: &str, body: Value) -> Result<Value, Value> {
    tauri::test::get_ipc_response(
        fenster,
        tauri::webview::InvokeRequest {
            cmd: befehl.into(),
            callback: tauri::ipc::CallbackFn(0),
            error: tauri::ipc::CallbackFn(1),
            url: (if cfg!(windows) {
                "http://tauri.localhost"
            } else {
                "tauri://localhost"
            })
            .parse()
            .unwrap(),
            body: tauri::ipc::InvokeBody::Json(body),
            headers: Default::default(),
            invoke_key: tauri::test::INVOKE_KEY.into(),
        },
    )
    .map(|antwort| antwort.deserialize::<Value>().unwrap())
}

#[test]
fn import_liest_mehrfachauswahl_nur_im_hauptfenster_und_bis_zur_freigabe() {
    let basis = tempfile::tempdir().unwrap();
    let app = testapp(basis.path(), |befehl, argumente| {
        assert_eq!(befehl, "auswaehlen");
        let ordner = PathBuf::from(argumente["ordner"].as_str().unwrap());
        fs::write(ordner.join("0"), b"<gesetz/>").unwrap();
        fs::write(ordner.join("1"), b"PK").unwrap();
        json!({"status":"ausgewaehlt","dateien":[
            {"name":"../Gesetz.xml", "groesse":9},
            {"name":"content://anbieter/Archiv.zip", "groesse":2}
        ]})
    });
    let hauptfenster = fenster(&app, "main");
    let fremdfenster = fenster(&app, "landesrecht");
    let auswaehlen = "mobile_importdateien_auswaehlen";
    let lesen = "mobile_importdatei_lesen";
    let freigeben = "mobile_importdateien_freigeben";

    assert!(ipc(&fremdfenster, auswaehlen, json!({})).is_err());
    let antwort = ipc(&hauptfenster, auswaehlen, json!({})).unwrap();
    assert_eq!(antwort["status"], "ausgewaehlt");
    assert_eq!(antwort["dateien"][0]["name"], "../Gesetz.xml");
    assert_eq!(
        antwort["dateien"][1]["name"],
        "content://anbieter/Archiv.zip"
    );
    let kennung = antwort["kennung"].as_str().unwrap();
    let argumente = json!({"kennung":kennung,"nummer":1,"offset":0,"laenge":2});
    assert_eq!(
        ipc(&hauptfenster, lesen, argumente.clone()).unwrap(),
        json!([80, 75])
    );
    assert!(ipc(&fremdfenster, lesen, argumente.clone()).is_err());
    assert!(ipc(&hauptfenster, auswaehlen, json!({})).is_err());
    assert!(ipc(
        &hauptfenster,
        lesen,
        json!({"kennung":"../","nummer":0,"offset":0,"laenge":1})
    )
    .is_err());
    ipc(&hauptfenster, freigeben, json!({"kennung":kennung})).unwrap();
    assert!(ipc(&hauptfenster, lesen, argumente).is_err());
    assert_eq!(fs::read_dir(basis.path()).unwrap().count(), 0);
    assert_ne!(
        ipc(&hauptfenster, auswaehlen, json!({})).unwrap()["kennung"],
        kennung
    );
}

#[test]
fn abbruch_und_providerfehler_entfernen_auch_bereits_angelegte_arbeitsdateien() {
    let basis = tempfile::tempdir().unwrap();
    let aufrufe = AtomicUsize::new(0);
    let app = testapp(basis.path(), move |_, argumente| {
        let ordner = PathBuf::from(argumente["ordner"].as_str().unwrap());
        fs::write(ordner.join("0"), "unvollständig".as_bytes()).unwrap();
        if aufrufe.fetch_add(1, Ordering::SeqCst) == 0 {
            json!({"status":"abgebrochen"})
        } else {
            json!({"status":"fehlgeschlagen","fehler":"Dokumentanbieter verweigert Zugriff"})
        }
    });
    let hauptfenster = fenster(&app, "main");
    for status in ["abgebrochen", "fehlgeschlagen"] {
        let ergebnis = ipc(&hauptfenster, "mobile_importdateien_auswaehlen", json!({})).unwrap();
        assert_eq!(ergebnis["status"], status);
        assert!(ergebnis.get("kennung").is_none());
        assert_eq!(fs::read_dir(basis.path()).unwrap().count(), 0);
    }
}

#[test]
fn export_uebergibt_nur_die_bestaetigte_arbeitsdatei_und_verbraucht_die_kennung() {
    let basis = tempfile::tempdir().unwrap();
    let app = testapp(basis.path(), |befehl, argumente| {
        let datei = PathBuf::from(argumente["datei"].as_str().unwrap());
        assert_eq!(datei.file_name().unwrap(), "BGB.xml");
        assert_eq!(fs::read(datei).unwrap(), b"<g/>");
        json!({"status":if befehl == "teilen" { "uebergeben" } else { "gespeichert" } })
    });
    let hauptfenster = fenster(&app, "main");
    let fremdfenster = fenster(&app, "landesrecht");
    let beginne = "mobiler_export_beginnen";
    let schreiben = "mobiler_export_schreiben";
    let ausgeben = "mobiler_export_ausgeben";
    assert!(ipc(&fremdfenster, beginne, json!({"name":"BGB.xml"})).is_err());
    assert!(ipc(&hauptfenster, beginne, json!({"name":"../BGB.xml"})).is_err());
    for (ziel, status) in [("speichern", "gespeichert"), ("teilen", "uebergeben")] {
        let kennung = ipc(&hauptfenster, beginne, json!({"name":"BGB.xml"})).unwrap();
        let abschnitt = json!({"kennung":kennung,"daten":[60,103,47,62]});
        assert!(ipc(&fremdfenster, schreiben, abschnitt.clone()).is_err());
        ipc(&hauptfenster, schreiben, abschnitt.clone()).unwrap();
        let ergebnis = ipc(
            &hauptfenster,
            ausgeben,
            json!({"kennung":kennung,"ziel":ziel}),
        )
        .unwrap();
        assert_eq!(ergebnis["status"], status);
        assert!(ipc(&hauptfenster, schreiben, abschnitt).is_err());
        assert_eq!(fs::read_dir(basis.path()).unwrap().count(), 0);
    }
}

#[test]
fn export_abbruch_und_speicherfehler_lassen_keine_arbeitsdatei_zurueck() {
    let basis = tempfile::tempdir().unwrap();
    let app = testapp(basis.path(), |befehl, argumente| {
        assert!(PathBuf::from(argumente["datei"].as_str().unwrap()).is_file());
        if befehl == "teilen" {
            json!({"status":"abgebrochen"})
        } else {
            json!({"status":"fehlgeschlagen","fehler":"Kein Schreibzugriff"})
        }
    });
    let hauptfenster = fenster(&app, "main");
    for (ziel, status) in [("speichern", "fehlgeschlagen"), ("teilen", "abgebrochen")] {
        let kennung = ipc(
            &hauptfenster,
            "mobiler_export_beginnen",
            json!({"name":"BGB.xml"}),
        )
        .unwrap();
        let ergebnis = ipc(
            &hauptfenster,
            "mobiler_export_ausgeben",
            json!({"kennung":kennung,"ziel":ziel}),
        )
        .unwrap();
        assert_eq!(ergebnis["status"], status);
        assert_eq!(fs::read_dir(basis.path()).unwrap().count(), 0);
    }
}
