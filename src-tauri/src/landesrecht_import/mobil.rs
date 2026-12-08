// Landesrecht-Import – unsichtbare native Browseransicht auf iOS und Android.
// Rust verwaltet Kennung, Adressprüfung, Fristen und die Begrenzung paralleler
// Abrufe; das native Plugin (Crate landesrecht-mobil: WKWebView bzw. Android
// WebView mit getrenntem Profil) öffnet, wertet aus und schließt die Ansicht.
// Die Ablauflogik ist über `NativeSchnittstelle` vom Plugin getrennt und wird
// mit einer Attrappe auch im Host-`cargo test` übersetzt und geprüft.

use std::future::Future;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::{Semaphore, SemaphorePermit};

use super::ablauf::Browseransicht;
use super::ist_landesrecht_navigation_erlaubt;

/// Höchstzahl gleichzeitig geöffneter unsichtbarer Ansichten.
const MAX_PARALLELE_ABRUFE: usize = 4;
/// Frist für jede einzelne Antwort des nativen Plugins.
const NATIVE_FRIST: Duration = Duration::from_secs(5);
const KEINE_ANTWORT: &str = "Die Browseransicht für Landesrecht antwortet nicht.";
const ADRESSE_UNZULAESSIG: &str = "Diese Adresse ist für den Landesrecht-Import nicht zugelassen.";

static NAECHSTE_KENNUNG: AtomicU64 = AtomicU64::new(1);

/// Aufruf eines Befehls des nativen Plugins (oeffnen, auswerten, schliessen).
pub(super) trait NativeSchnittstelle {
    fn aufrufen(
        &self,
        befehl: &str,
        argumente: Value,
    ) -> impl Future<Output = Result<Value, String>>;
}

/// Eine geöffnete native Ansicht; belegt bis zum Verwerfen einen Abrufplatz.
pub(super) struct NativeAnsicht<'a, N> {
    native: N,
    kennung: String,
    _platz: SemaphorePermit<'a>,
}

async fn mit_frist(
    native: &impl NativeSchnittstelle,
    befehl: &str,
    argumente: Value,
) -> Result<Value, String> {
    tokio::time::timeout(NATIVE_FRIST, native.aufrufen(befehl, argumente))
        .await
        .map_err(|_| KEINE_ANTWORT.to_string())?
}

/// Öffnet eine Ansicht nur für zugelassene Portaladressen und nur, solange
/// ein Abrufplatz frei ist. Scheitert das native Öffnen, wird die Ansicht
/// sofort wieder geschlossen.
async fn ansicht_oeffnen<'a, N: NativeSchnittstelle>(
    native: N,
    plaetze: &'a Semaphore,
    url: &str,
) -> Result<NativeAnsicht<'a, N>, String> {
    let ziel: tauri::Url = url.parse().map_err(|_| ADRESSE_UNZULAESSIG.to_string())?;
    if !ist_landesrecht_navigation_erlaubt(&ziel) {
        return Err(ADRESSE_UNZULAESSIG.into());
    }
    let platz = plaetze
        .try_acquire()
        .map_err(|_| format!("Es laufen bereits {MAX_PARALLELE_ABRUFE} Abrufe für Landesrecht."))?;
    let ansicht = NativeAnsicht {
        native,
        kennung: NAECHSTE_KENNUNG.fetch_add(1, Ordering::Relaxed).to_string(),
        _platz: platz,
    };
    let auftrag = json!({ "kennung": ansicht.kennung, "url": ziel.as_str() });
    if let Err(fehler) = mit_frist(&ansicht.native, "oeffnen", auftrag).await {
        let _ = ansicht_schliessen(&ansicht).await;
        return Err(fehler);
    }
    Ok(ansicht)
}

impl<N: NativeSchnittstelle> Browseransicht for NativeAnsicht<'_, N> {
    async fn auswerten(&self, skript: &str) -> Result<String, String> {
        #[derive(Deserialize)]
        struct Auswertung {
            wert: String,
        }
        let auftrag = json!({ "kennung": self.kennung, "skript": skript });
        let antwort = mit_frist(&self.native, "auswerten", auftrag).await?;
        serde_json::from_value::<Auswertung>(antwort)
            .map(|a| a.wert)
            .map_err(|e| format!("Unerwartete Antwort der Browseransicht für Landesrecht: {e}"))
    }
}

async fn ansicht_schliessen<N: NativeSchnittstelle>(
    ansicht: &NativeAnsicht<'_, N>,
) -> Result<(), String> {
    let auftrag = json!({ "kennung": ansicht.kennung });
    mit_frist(&ansicht.native, "schliessen", auftrag)
        .await
        .map(|_| ())
}

#[cfg(mobile)]
pub(crate) use plugin::einrichten;
#[cfg(mobile)]
pub(super) use plugin::{hintergrund_ansicht_erzeugen, hintergrund_ansicht_schliessen};

/// Anbindung an das native Plugin; nur auf iOS/Android übersetzt.
#[cfg(mobile)]
mod plugin {
    use super::*;
    use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
    use tauri::{AppHandle, Manager, Wry};

    /// Java-Paket der Plugin-Klasse im Android-Modul von landesrecht-mobil.
    #[cfg(target_os = "android")]
    const ANDROID_PAKET: &str = "org.lexlata.landesrecht";

    static ABRUFPLAETZE: Semaphore = Semaphore::const_new(MAX_PARALLELE_ABRUFE);

    #[derive(Clone)]
    pub(crate) struct LandesrechtPlugin(PluginHandle<Wry>);

    impl NativeSchnittstelle for LandesrechtPlugin {
        async fn aufrufen(&self, befehl: &str, argumente: Value) -> Result<Value, String> {
            self.0
                .run_mobile_plugin_async(befehl, argumente)
                .await
                .map_err(|fehler| fehler.to_string())
        }
    }

    pub(crate) type HintergrundAnsicht = NativeAnsicht<'static, LandesrechtPlugin>;

    pub(crate) fn einrichten() -> TauriPlugin<Wry> {
        // Die Pluginbefehle werden ausschließlich aus Rust aufgerufen. Das Plugin
        // registriert weder JS-Befehle noch ein Skript für die App-WebView.
        Builder::new("landesrecht")
            .setup(|app, api| {
                #[cfg(target_os = "android")]
                let handle = api.register_android_plugin(ANDROID_PAKET, "LandesrechtPlugin")?;
                #[cfg(target_os = "ios")]
                let handle = landesrecht_mobil::registriere_ios(&api)?;
                app.manage(LandesrechtPlugin(handle));
                Ok(())
            })
            .build()
    }

    pub(crate) async fn hintergrund_ansicht_erzeugen(
        app: &AppHandle,
        _label_praefix: &str,
        url: &str,
    ) -> Result<HintergrundAnsicht, String> {
        let plugin = app.state::<LandesrechtPlugin>().inner().clone();
        ansicht_oeffnen(plugin, &ABRUFPLAETZE, url).await
    }

    pub(crate) async fn hintergrund_ansicht_schliessen(
        ansicht: &HintergrundAnsicht,
    ) -> Result<(), String> {
        ansicht_schliessen(ansicht).await
    }
}

#[cfg(test)]
mod tests {
    use super::super::ablauf::portalattrappe::Portalattrappe;
    use super::super::ablauf::{gesamtausgabe_auslesen, mit_bereinigung};
    use super::*;
    use std::cell::RefCell;
    use std::rc::Rc;

    const PORTAL: &str = "https://www.landesrecht-bw.de/perma?j=lbo_BW";

    #[derive(Clone, Copy)]
    enum Antwort {
        Erfolg,
        Fehler,
        Ausbleibend,
    }

    /// Ersetzt das native Plugin; protokolliert jeden Befehl samt Argumenten.
    #[derive(Clone)]
    struct Attrappe {
        protokoll: Rc<RefCell<Vec<(String, Value)>>>,
        portal: Rc<Portalattrappe>,
        oeffnen: Antwort,
        auswerten: Antwort,
    }

    impl Attrappe {
        fn neu() -> Self {
            Self {
                protokoll: Rc::default(),
                portal: Rc::new(Portalattrappe::fertig()),
                oeffnen: Antwort::Erfolg,
                auswerten: Antwort::Erfolg,
            }
        }
        fn befehle(&self) -> Vec<String> {
            self.protokoll
                .borrow()
                .iter()
                .map(|(b, _)| b.clone())
                .collect()
        }
        fn kennungen(&self) -> Vec<Value> {
            let protokoll = self.protokoll.borrow();
            protokoll
                .iter()
                .map(|(_, a)| a["kennung"].clone())
                .collect()
        }
    }

    impl NativeSchnittstelle for Attrappe {
        async fn aufrufen(&self, befehl: &str, argumente: Value) -> Result<Value, String> {
            self.protokoll
                .borrow_mut()
                .push((befehl.to_string(), argumente.clone()));
            let antwort = match befehl {
                "oeffnen" => self.oeffnen,
                "auswerten" => self.auswerten,
                _ => Antwort::Erfolg,
            };
            match antwort {
                Antwort::Fehler => Err(format!("Native Ablehnung bei {befehl}.")),
                Antwort::Ausbleibend => std::future::pending().await,
                Antwort::Erfolg if befehl == "auswerten" => {
                    let skript = argumente["skript"].as_str().unwrap_or_default();
                    Ok(json!({ "wert": self.portal.auswerten(skript).await? }))
                }
                Antwort::Erfolg => Ok(Value::Null),
            }
        }
    }

    /// Ablauf wie in lade_gesetz_html_bw: öffnen, auslesen, immer schließen.
    async fn abruf(native: Attrappe, plaetze: &Semaphore) -> Result<String, String> {
        let ansicht = ansicht_oeffnen(native, plaetze, PORTAL).await?;
        mit_bereinigung(gesamtausgabe_auslesen(&ansicht, |_| {}), || {
            ansicht_schliessen(&ansicht)
        })
        .await
    }

    fn plaetze() -> Semaphore {
        Semaphore::new(MAX_PARALLELE_ABRUFE)
    }

    #[tokio::test(start_paused = true)]
    async fn erfolg_liefert_html_schliesst_genau_einmal_und_gibt_den_platz_frei() {
        let native = Attrappe::neu();
        let plaetze = plaetze();
        let html = abruf(native.clone(), &plaetze).await.unwrap();
        assert_eq!(html, native.portal.html);
        let befehle = native.befehle();
        assert_eq!(befehle.first().map(String::as_str), Some("oeffnen"));
        assert_eq!(befehle.last().map(String::as_str), Some("schliessen"));
        assert_eq!(befehle.iter().filter(|b| *b == "schliessen").count(), 1);
        // Alle Befehle betreffen dieselbe Ansicht.
        let kennungen = native.kennungen();
        assert!(kennungen.iter().all(|k| *k == kennungen[0]));
        assert_eq!(plaetze.available_permits(), MAX_PARALLELE_ABRUFE);
    }

    #[tokio::test(start_paused = true)]
    async fn fehler_der_ansicht_schliesst_und_gibt_den_platz_frei() {
        let native = Attrappe {
            auswerten: Antwort::Fehler,
            ..Attrappe::neu()
        };
        let plaetze = plaetze();
        let fehler = abruf(native.clone(), &plaetze).await.unwrap_err();
        assert!(
            fehler.contains("Native Ablehnung bei auswerten"),
            "{fehler}"
        );
        assert_eq!(
            native.befehle().last().map(String::as_str),
            Some("schliessen")
        );
        assert_eq!(plaetze.available_permits(), MAX_PARALLELE_ABRUFE);
    }

    #[tokio::test(start_paused = true)]
    async fn unvollstaendiges_ergebnis_schliesst_und_gibt_den_platz_frei() {
        let native = Attrappe {
            portal: Rc::new(Portalattrappe {
                doclayout: false,
                ..Portalattrappe::fertig()
            }),
            ..Attrappe::neu()
        };
        let plaetze = plaetze();
        let fehler = abruf(native.clone(), &plaetze).await.unwrap_err();
        assert!(fehler.contains("erwartete Inhalt fehlt"), "{fehler}");
        assert_eq!(
            native.befehle().last().map(String::as_str),
            Some("schliessen")
        );
        assert_eq!(plaetze.available_permits(), MAX_PARALLELE_ABRUFE);
    }

    #[tokio::test(start_paused = true)]
    async fn ausbleibende_native_antwort_endet_nach_frist_und_schliesst() {
        let native = Attrappe {
            auswerten: Antwort::Ausbleibend,
            ..Attrappe::neu()
        };
        let plaetze = plaetze();
        let beginn = tokio::time::Instant::now();
        assert_eq!(
            abruf(native.clone(), &plaetze).await.unwrap_err(),
            KEINE_ANTWORT
        );
        assert_eq!(beginn.elapsed(), NATIVE_FRIST);
        assert_eq!(
            native.befehle().last().map(String::as_str),
            Some("schliessen")
        );
        assert_eq!(plaetze.available_permits(), MAX_PARALLELE_ABRUFE);
    }

    #[tokio::test(start_paused = true)]
    async fn gescheitertes_oeffnen_schliesst_sofort_und_gibt_den_platz_frei() {
        for (oeffnen, erwartet) in [
            (Antwort::Fehler, "Native Ablehnung bei oeffnen."),
            (Antwort::Ausbleibend, KEINE_ANTWORT),
        ] {
            let native = Attrappe {
                oeffnen,
                ..Attrappe::neu()
            };
            let plaetze = plaetze();
            assert_eq!(abruf(native.clone(), &plaetze).await.unwrap_err(), erwartet);
            assert_eq!(native.befehle(), ["oeffnen", "schliessen"]);
            assert_eq!(plaetze.available_permits(), MAX_PARALLELE_ABRUFE);
        }
    }

    #[tokio::test]
    async fn unerwartete_antwort_ist_ein_fehler() {
        struct Stumm;
        impl NativeSchnittstelle for Stumm {
            async fn aufrufen(&self, _: &str, _: Value) -> Result<Value, String> {
                Ok(json!({}))
            }
        }
        let plaetze = plaetze();
        let ansicht = ansicht_oeffnen(Stumm, &plaetze, PORTAL).await.unwrap();
        let fehler = ansicht.auswerten("1").await.unwrap_err();
        assert!(fehler.starts_with("Unerwartete Antwort"), "{fehler}");
    }

    #[tokio::test]
    async fn begrenzt_parallele_abrufe_und_vergibt_eindeutige_kennungen() {
        let native = Attrappe::neu();
        let plaetze = plaetze();
        let mut offen = Vec::new();
        for _ in 0..MAX_PARALLELE_ABRUFE {
            offen.push(
                ansicht_oeffnen(native.clone(), &plaetze, PORTAL)
                    .await
                    .unwrap(),
            );
        }
        let fehler = ansicht_oeffnen(native.clone(), &plaetze, PORTAL)
            .await
            .err()
            .unwrap();
        assert_eq!(fehler, "Es laufen bereits 4 Abrufe für Landesrecht.");
        // Der abgelehnte Abruf erreicht das native Plugin nicht.
        assert_eq!(native.befehle().len(), MAX_PARALLELE_ABRUFE);
        let mut kennungen = native.kennungen();
        kennungen.dedup();
        assert_eq!(kennungen.len(), MAX_PARALLELE_ABRUFE);

        offen.pop();
        assert!(ansicht_oeffnen(native, &plaetze, PORTAL).await.is_ok());
    }

    #[tokio::test]
    async fn oeffnet_nur_zugelassene_portaladressen_ohne_nativen_aufruf() {
        let native = Attrappe::neu();
        let plaetze = plaetze();
        for url in [
            "https://example.org/",
            "http://www.landesrecht-bw.de/perma?j=lbo_BW",
            "https://www.landesrecht-bw.de.example.org/",
            "https://name@www.landesrecht-bw.de/",
            "https://www.landesrecht-bw.de:444/",
            "keine Adresse",
        ] {
            let fehler = ansicht_oeffnen(native.clone(), &plaetze, url)
                .await
                .err()
                .unwrap();
            assert_eq!(fehler, ADRESSE_UNZULAESSIG, "{url}");
        }
        assert!(native.befehle().is_empty());
        assert_eq!(plaetze.available_permits(), MAX_PARALLELE_ABRUFE);
    }

    #[tokio::test]
    async fn oeffnen_uebergibt_die_gepruefte_adresse() {
        let native = Attrappe::neu();
        let plaetze = plaetze();
        let _ansicht = ansicht_oeffnen(native.clone(), &plaetze, PORTAL)
            .await
            .unwrap();
        assert_eq!(native.protokoll.borrow()[0].1["url"], PORTAL);
    }
}
