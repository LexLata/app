// commands/entwicklerlauf/auftragsdatei.rs
// Temporärer JSON-Auftrag aus `npm run gesetze`: einmal laden, streng prüfen, Dateizuordnung je Gesetz.
use super::*;
use std::collections::{BTreeMap, HashSet};

/// Ein konkret geplantes Gesetz; `dateien` nennt je Dateiart den physischen (dekodierten) Namen.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Gesetzauftrag {
    pub(super) kurztitel: String,
    langtitel: String,
    abrufkennung: String,
    #[serde(skip_serializing)]
    dateien: BTreeMap<String, String>,
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Auftragsdatei {
    kennung: String,
    aktion: String,
    normgeber: String,
    #[serde(default)]
    debug: Option<bool>,
    gesetze: Vec<Gesetzauftrag>,
}

/// Aktionen mit Dateiauftrag.
const AKTIONEN: [&str; 3] = ["gesetzesxml", "quelldateien", "praefixstrukturen"];

/// Präfixliste des Normgebers im Repository (Elternordner von `arbeitsdaten/`).
const PRAEFIXLISTEN: &str = "docs/daten/praefixstrukturen";

/// Erforderliche und zulässige Dateiarten je Aktion und Normgeber: GesetzesXML-Erzeugung liest
/// Quellen und schreibt GesetzesXML; Quellenbeschaffung kennt ausschließlich Quelldateien;
/// Präfixbefunde lesen ausschließlich GesetzesXML.
fn dateiarten(aktion: &str, normgeber: &str) -> (&'static [&'static str], &'static [&'static str]) {
    match (aktion, normgeber == "eu") {
        ("praefixstrukturen", _) => (&["gesetzesxml"], &["gesetzesxml"]),
        ("quelldateien", true) => (
            &["herkunft", "konsolidiert", "original"],
            &["herkunft", "konsolidiert", "original"],
        ),
        ("quelldateien", false) => (&["quelle"], &["quelle"]),
        (_, true) => (
            &["herkunft", "gesetzesxml"],
            &["herkunft", "konsolidiert", "original", "gesetzesxml"],
        ),
        (_, false) => (&["quelle", "gesetzesxml"], &["quelle", "gesetzesxml"]),
    }
}

/// Ob die Aktion eines Dateiauftrags diese Dateiart schreiben darf: GesetzesXML-Erzeugung nur
/// GesetzesXML, Quellenbeschaffung nur Quelldateien (nie GesetzesXML); Präfixbefunde schreiben
/// keine Arbeitsdatei, sondern nur die Präfixliste des Auftrags.
pub(super) fn darf_schreiben(aktion: &str, art: &str) -> bool {
    match aktion {
        "gesetzesxml" => art == "gesetzesxml",
        "quelldateien" => art != "gesetzesxml",
        _ => false,
    }
}

/// Ob die Aktion eines Dateiauftrags diese Dateiart löschen darf: nur die Quellenbeschaffung die
/// EU-Herkunftsangabe, bevor sie Archive derselben Gruppe ersetzt.
pub(super) fn darf_loeschen(aktion: &str, art: &str) -> bool {
    aktion == "quelldateien" && art == "herkunft"
}

/// Pfad der Abschlussantwort neben der Auftragsdatei.
pub(super) fn antwortpfad(auftragspfad: &Path) -> Result<PathBuf, String> {
    let stamm = auftragspfad
        .file_stem()
        .and_then(|s| s.to_str())
        .ok_or("Ungültiger Auftragspfad.")?;
    Ok(auftragspfad.with_file_name(format!("{stamm}.antwort.json")))
}

/// Liest `arbeitsdaten/auftraege/<kennung>-<normgeber>.json`. Der Arbeitsordner ergibt sich aus der
/// Lage der Datei; jede Abweichung von Pfad, Feldern oder Dateizuordnung weist den Auftrag ab.
pub(super) fn lade(pfad: &str) -> Result<Auftrag, String> {
    let pfad = absoluter_pfad(Some(pfad.to_owned()))?;
    let ordner = pfad.parent().ok_or("Auftragsordner fehlt.")?;
    if ordner.file_name().and_then(|n| n.to_str()) != Some("auftraege") {
        return Err("Auftragsdatei liegt nicht im Auftragsordner.".into());
    }
    let arbeitsdaten = ordner.parent().ok_or("Arbeitsordner fehlt.")?.to_path_buf();
    let meta = fs::symlink_metadata(&pfad).map_err(|e| format!("Auftragsdatei: {e}"))?;
    if !meta.is_file() {
        return Err("Auftragsdatei ist keine reguläre Datei.".into());
    }
    let text = fs::read_to_string(&pfad).map_err(|e| format!("Auftragsdatei: {e}"))?;
    let datei: Auftragsdatei =
        serde_json::from_str(&text).map_err(|e| format!("Ungültige Auftragsdatei: {e}"))?;
    pruefe(&datei, &pfad)?;
    let antwort = antwortpfad(&pfad)?;
    let liste = if datei.aktion == "praefixstrukturen" {
        let repository = arbeitsdaten.parent().ok_or("Repository fehlt.")?;
        Some(absoluter_pfad(Some(
            repository
                .join(PRAEFIXLISTEN)
                .join(format!("{}.xml", datei.normgeber))
                .to_string_lossy()
                .into_owned(),
        ))?)
    } else {
        None
    };
    Ok(Auftrag {
        normgeber: datei.normgeber,
        debug: datei.debug.filter(|d| *d),
        modus: datei.aktion,
        kennung: datei.kennung,
        gesetze: datei.gesetze,
        datei: liste,
        arbeitsdaten,
        antwort,
    })
}

fn pruefe(datei: &Auftragsdatei, pfad: &Path) -> Result<(), String> {
    if !AKTIONEN.contains(&datei.aktion.as_str()) {
        return Err("Ungültige Aktion im Auftrag.".into());
    }
    if !["de-bund", "de-bw", "eu"].contains(&datei.normgeber.as_str())
        || (datei.aktion == "praefixstrukturen" && datei.normgeber == "eu")
    {
        return Err("Ungültiger Normgeber im Auftrag.".into());
    }
    if datei.kennung.is_empty()
        || datei.kennung.len() > 80
        || !datei
            .kennung
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
    {
        return Err("Ungültige Auftragskennung.".into());
    }
    if pfad.file_name().and_then(|n| n.to_str())
        != Some(format!("{}-{}.json", datei.kennung, datei.normgeber).as_str())
    {
        return Err("Auftragsdatei passt nicht zu Kennung und Normgeber.".into());
    }
    if datei.debug == Some(false) {
        return Err("Ungültige Debugoption.".into());
    }
    if datei.gesetze.is_empty() {
        return Err("Auftrag ohne Gesetze.".into());
    }
    let (pflicht, erlaubt) = dateiarten(&datei.aktion, &datei.normgeber);
    let mut titel = HashSet::new();
    let mut namen: HashSet<(String, String)> = HashSet::new();
    for gesetz in &datei.gesetze {
        if gesetz.kurztitel.trim().is_empty() || gesetz.abrufkennung.trim().is_empty() {
            return Err("Gesetz ohne Kurztitel oder Abrufkennung.".into());
        }
        if !titel.insert(gesetz.kurztitel.to_lowercase()) {
            return Err(format!("Gesetz mehrfach im Auftrag: {}", gesetz.kurztitel));
        }
        if pflicht.iter().any(|art| !gesetz.dateien.contains_key(*art))
            || gesetz
                .dateien
                .keys()
                .any(|art| !erlaubt.contains(&art.as_str()))
        {
            return Err(format!("Ungültige Dateizuordnung: {}", gesetz.kurztitel));
        }
        for (art, name) in &gesetz.dateien {
            arbeitsdateiname(name, "xml")?;
            if !namen.insert((art.clone(), name.to_lowercase())) {
                return Err(format!("Datei mehrfach im Auftrag: {name}"));
            }
        }
    }
    Ok(())
}

/// Physischer Name einer Datei des Auftrags; fremde Gesetze oder Dateiarten werden abgewiesen.
pub(super) fn zugeordneter_name<'a>(
    gesetze: &'a [Gesetzauftrag],
    art: &str,
    kurztitel: &str,
) -> Result<&'a str, String> {
    gesetze
        .iter()
        .find(|g| g.kurztitel == kurztitel)
        .and_then(|g| g.dateien.get(art))
        .map(String::as_str)
        .ok_or_else(|| format!("Datei gehört nicht zum Auftrag: {art} {kurztitel}"))
}

#[cfg(test)]
mod tests {
    use super::super::tests::Ordner;
    use super::*;

    fn gesetz(kurztitel: &str, dateien: &[(&str, &str)]) -> serde_json::Value {
        serde_json::json!({
            "kurztitel": kurztitel,
            "langtitel": format!("Gesetz {kurztitel}"),
            "abrufkennung": kurztitel.to_lowercase(),
            "dateien": dateien.iter().map(|(a, n)| (a.to_string(), serde_json::json!(n))).collect::<serde_json::Map<_, _>>(),
        })
    }
    fn schreibe(o: &Ordner, name: &str, wert: &serde_json::Value) -> PathBuf {
        let ordner = o.0.join("arbeitsdaten/auftraege");
        fs::create_dir_all(&ordner).unwrap();
        let pfad = ordner.join(name);
        fs::write(&pfad, serde_json::to_string(wert).unwrap()).unwrap();
        pfad
    }
    fn gueltig(gesetze: Vec<serde_json::Value>) -> serde_json::Value {
        serde_json::json!({ "kennung": "k-1", "aktion": "gesetzesxml", "normgeber": "de-bund", "gesetze": gesetze })
    }
    fn lade_pfad(p: &Path) -> Result<Auftrag, String> {
        lade(p.to_str().unwrap())
    }

    #[test]
    fn grosse_listen_und_kommas_bleiben_vollstaendig_erhalten() {
        let o = Ordner::neu();
        let gesetze = (0..5000)
            .map(|i| {
                let k = format!("G {i}, Teil/{i}");
                gesetz(&k, &[("quelle", &k), ("gesetzesxml", &k)])
            })
            .collect();
        let a = lade_pfad(&schreibe(&o, "k-1-de-bund.json", &gueltig(gesetze))).unwrap();
        let liste = &a.gesetze;
        assert_eq!(liste.len(), 5000);
        assert_eq!(liste[4999].kurztitel, "G 4999, Teil/4999");
        assert_eq!(a.arbeitsdaten, o.0.join("arbeitsdaten"));
        assert_eq!(
            a.antwort,
            o.0.join("arbeitsdaten/auftraege/k-1-de-bund.antwort.json")
        );
        let serialisiert = serde_json::to_value(&a).unwrap();
        assert_eq!(serialisiert["modus"], "gesetzesxml");
        assert_eq!(serialisiert["kennung"], "k-1");
        assert!(serialisiert["gesetze"][0].get("dateien").is_none());
    }

    #[test]
    fn ungueltige_felder_und_ziele_werden_abgewiesen() {
        let o = Ordner::neu();
        let bund = |k: &str| gesetz(k, &[("quelle", k), ("gesetzesxml", k)]);
        let mut faelle: Vec<(&str, serde_json::Value)> = Vec::new();
        let mut f = gueltig(vec![bund("GG")]);
        f["aktion"] = "kopieren".into();
        faelle.push(("k-1-de-bund.json", f));
        let mut f = gueltig(vec![bund("GG")]);
        f["normgeber"] = "de-by".into();
        faelle.push(("k-1-de-by.json", f));
        let mut f = gueltig(vec![bund("GG")]);
        f["unbekannt"] = true.into();
        faelle.push(("k-1-de-bund.json", f));
        let mut f = gueltig(vec![bund("GG")]);
        f["kennung"] = "../x".into();
        faelle.push(("k-1-de-bund.json", f));
        faelle.push(("anders-de-bund.json", gueltig(vec![bund("GG")])));
        faelle.push(("k-1-de-bund.json", gueltig(vec![])));
        faelle.push(("k-1-de-bund.json", gueltig(vec![bund("GG"), bund("gg")])));
        faelle.push(("k-1-de-bund.json", gueltig(vec![bund(" ")])));
        faelle.push((
            "k-1-de-bund.json",
            gueltig(vec![gesetz("GG", &[("gesetzesxml", "GG")])]),
        ));
        faelle.push((
            "k-1-de-bund.json",
            gueltig(vec![gesetz(
                "GG",
                &[("quelle", "GG"), ("gesetzesxml", "GG"), ("herkunft", "GG")],
            )]),
        ));
        faelle.push((
            "k-1-de-bund.json",
            gueltig(vec![gesetz(
                "GG",
                &[("quelle", "GG"), ("gesetzesxml", &"a".repeat(300))],
            )]),
        ));
        let mut f = gueltig(vec![bund("GG")]);
        f["debug"] = false.into();
        faelle.push(("k-1-de-bund.json", f));
        // Präfixbefunde: nur Bund/BW, nur GesetzesXML.
        let mut f = gueltig(vec![gesetz("GG", &[("gesetzesxml", "GG")])]);
        f["aktion"] = "praefixstrukturen".into();
        f["normgeber"] = "eu".into();
        faelle.push(("k-1-eu.json", f));
        let mut f = gueltig(vec![bund("GG")]);
        f["aktion"] = "praefixstrukturen".into();
        faelle.push(("k-1-de-bund.json", f));
        for (name, wert) in faelle {
            let pfad = schreibe(&o, name, &wert);
            assert!(lade_pfad(&pfad).is_err(), "{name}: {wert}");
            fs::remove_file(pfad).unwrap();
        }
        // Falscher Ordner und relativer Pfad.
        let falsch = o.0.join("k-1-de-bund.json");
        fs::write(
            &falsch,
            serde_json::to_string(&gueltig(vec![bund("GG")])).unwrap(),
        )
        .unwrap();
        assert!(lade_pfad(&falsch).is_err());
        assert!(lade("auftraege/k-1-de-bund.json").is_err());
        assert!(lade_pfad(&o.0.join("arbeitsdaten/auftraege/fehlt-de-bund.json")).is_err());
    }

    #[test]
    fn eu_braucht_herkunft_und_erlaubt_archive() {
        let o = Ordner::neu();
        let mut wert = gueltig(vec![gesetz(
            "DSGVO",
            &[
                ("herkunft", "DSGVO"),
                ("konsolidiert", "DSGVO"),
                ("gesetzesxml", "dsgvo"),
            ],
        )]);
        wert["normgeber"] = "eu".into();
        assert!(lade_pfad(&schreibe(&o, "k-1-eu.json", &wert)).is_ok());
        wert["gesetze"][0]["dateien"] =
            serde_json::json!({ "quelle": "DSGVO", "gesetzesxml": "DSGVO" });
        assert!(lade_pfad(&schreibe(&o, "k-1-eu.json", &wert)).is_err());
    }

    #[test]
    fn quelldateiauftrag_kennt_nur_quelldateien() {
        let o = Ordner::neu();
        let mut wert = gueltig(vec![gesetz("GG", &[("quelle", "GG")])]);
        wert["aktion"] = "quelldateien".into();
        let a = lade_pfad(&schreibe(&o, "k-1-de-bund.json", &wert)).unwrap();
        assert_eq!(a.modus, "quelldateien");
        wert["gesetze"][0]["dateien"] = serde_json::json!({ "quelle": "GG", "gesetzesxml": "GG" });
        assert!(lade_pfad(&schreibe(&o, "k-1-de-bund.json", &wert)).is_err());
        wert["normgeber"] = "eu".into();
        wert["gesetze"][0]["dateien"] =
            serde_json::json!({ "herkunft": "GG", "konsolidiert": "GG" });
        assert!(lade_pfad(&schreibe(&o, "k-1-eu.json", &wert)).is_err());
        wert["gesetze"][0]["dateien"] =
            serde_json::json!({ "herkunft": "GG", "konsolidiert": "GG", "original": "GG" });
        assert!(lade_pfad(&schreibe(&o, "k-1-eu.json", &wert)).is_ok());
    }

    #[test]
    fn zuordnung_nur_fuer_auftragsgesetze_und_genannte_dateiarten() {
        let o = Ordner::neu();
        let a = lade_pfad(&schreibe(
            &o,
            "k-1-de-bund.json",
            &gueltig(vec![gesetz(
                "GG",
                &[("quelle", "gg"), ("gesetzesxml", "GG")],
            )]),
        ))
        .unwrap();
        let g = &a.gesetze;
        assert_eq!(zugeordneter_name(g, "quelle", "GG").unwrap(), "gg");
        assert!(zugeordneter_name(g, "quelle", "gg").is_err());
        assert!(zugeordneter_name(g, "herkunft", "GG").is_err());
        assert!(zugeordneter_name(g, "quelle", "BGB").is_err());
    }

    #[cfg(unix)]
    #[test]
    fn verknuepfte_auftragsdatei_wird_abgewiesen() {
        let o = Ordner::neu();
        let echt = schreibe(
            &o,
            "echt.json",
            &gueltig(vec![gesetz(
                "GG",
                &[("quelle", "GG"), ("gesetzesxml", "GG")],
            )]),
        );
        let link = o.0.join("arbeitsdaten/auftraege/k-1-de-bund.json");
        std::os::unix::fs::symlink(&echt, &link).unwrap();
        assert!(lade_pfad(&link).is_err());
    }
}
