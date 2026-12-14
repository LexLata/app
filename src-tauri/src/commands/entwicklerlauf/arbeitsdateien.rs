// commands/entwicklerlauf/arbeitsdateien.rs
// Sichere Repository-Arbeitsdateien für Quellen, Herkunft und GesetzesXML.
use super::*;

#[derive(Debug, Clone, Copy, serde::Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Dateiart {
    Quelle,
    Konsolidiert,
    Original,
    Herkunft,
    Gesetzesxml,
}

impl Dateiart {
    fn name(self) -> &'static str {
        match self {
            Dateiart::Quelle => "quelle",
            Dateiart::Konsolidiert => "konsolidiert",
            Dateiart::Original => "original",
            Dateiart::Herkunft => "herkunft",
            Dateiart::Gesetzesxml => "gesetzesxml",
        }
    }
}

/// Dateiaufträge erreichen nur die zugeordneten Dateien ihrer Gesetze und schreiben nur die für
/// ihre Aktion erlaubten Dateiarten.
fn physischer_name<'a>(
    auftrag: &'a Auftrag,
    art: Dateiart,
    kurztitel: &str,
    schreibend: bool,
) -> Result<&'a str, String> {
    if schreibend && !super::auftragsdatei::darf_schreiben(&auftrag.modus, art.name()) {
        return Err(format!(
            "Dieser Auftrag darf {} nicht schreiben.",
            art.name()
        ));
    }
    super::auftragsdatei::zugeordneter_name(&auftrag.gesetze, art.name(), kurztitel)
}

fn ordner_und_endung(auftrag: &Auftrag, art: Dateiart) -> Result<(PathBuf, &str), String> {
    let basis = &auftrag.arbeitsdaten;
    let normgeber = auftrag.normgeber.as_str();
    match (normgeber, art) {
        (_, Dateiart::Gesetzesxml) => Ok((basis.join("gesetzesxml").join(normgeber), "xml")),
        ("de-bund", Dateiart::Quelle) => Ok((basis.join("quelldateien/de-bund"), "xml")),
        ("de-bw", Dateiart::Quelle) => Ok((basis.join("quelldateien/de-bw"), "html")),
        ("eu", Dateiart::Herkunft) => Ok((basis.join("quelldateien/eu/herkunft"), "json")),
        ("eu", Dateiart::Konsolidiert) => Ok((basis.join("quelldateien/eu/konsolidiert"), "zip")),
        ("eu", Dateiart::Original) => Ok((basis.join("quelldateien/eu/original"), "zip")),
        _ => Err("Dateiart passt nicht zum Normgeber.".into()),
    }
}

pub(super) fn dateipfad(
    auftrag: &Auftrag,
    art: Dateiart,
    kurztitel: &str,
) -> Result<PathBuf, String> {
    let (ordner, endung) = ordner_und_endung(auftrag, art)?;
    let ziel = ordner.join(arbeitsdateiname(kurztitel, endung)?);
    absoluter_pfad(Some(ziel.to_string_lossy().into_owned()))
}

fn lesen(auftrag: &Auftrag, art: Dateiart, kurztitel: &str) -> Result<Option<Vec<u8>>, String> {
    let name = physischer_name(auftrag, art, kurztitel, false)?;
    match fs::read(dateipfad(auftrag, art, name)?) {
        Ok(inhalt) => Ok(Some(inhalt)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}
fn schreiben(
    auftrag: &Auftrag,
    art: Dateiart,
    kurztitel: &str,
    inhalt: &[u8],
) -> Result<(), String> {
    let name = physischer_name(auftrag, art, kurztitel, true)?;
    let ziel = dateipfad(auftrag, art, name)?;
    let basis = ziel.parent().ok_or("Basisordner fehlt.")?;
    fs::create_dir_all(basis).map_err(|e| e.to_string())?;
    absoluter_pfad(Some(ziel.to_string_lossy().into_owned()))?;
    super::super::datei_io::atomar_bytes_in_basis_schreiben(
        basis,
        Path::new(ziel.file_name().ok_or("Dateiname fehlt.")?),
        inhalt,
    )
}
fn loeschen(auftrag: &Auftrag, art: Dateiart, kurztitel: &str) -> Result<(), String> {
    if !super::auftragsdatei::darf_loeschen(&auftrag.modus, art.name()) {
        return Err(format!("Dieser Auftrag darf {} nicht löschen.", art.name()));
    }
    let name = physischer_name(auftrag, art, kurztitel, false)?;
    match fs::remove_file(dateipfad(auftrag, art, name)?) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub async fn entwicklerlauf_arbeitsdatei_lesen(
    art: Dateiart,
    kurztitel: String,
) -> Result<Option<String>, String> {
    dateiarbeit_im_hintergrund(
        format!("Arbeitsdatei lesen ({kurztitel})"),
        move |auftrag| {
            if matches!(art, Dateiart::Konsolidiert | Dateiart::Original) {
                return Err("Archive als Bytes lesen.".into());
            }
            lesen(&auftrag, art, &kurztitel)?
                .map(|bytes| String::from_utf8(bytes).map_err(|e| e.to_string()))
                .transpose()
        },
    )
    .await
}
#[tauri::command]
pub async fn entwicklerlauf_arbeitsdatei_schreiben(
    art: Dateiart,
    kurztitel: String,
    inhalt: String,
) -> Result<(), String> {
    dateiarbeit_im_hintergrund(
        format!("Arbeitsdatei schreiben ({kurztitel})"),
        move |auftrag| {
            if matches!(art, Dateiart::Konsolidiert | Dateiart::Original) {
                return Err("Archive als Bytes schreiben.".into());
            }
            schreiben(&auftrag, art, &kurztitel, inhalt.as_bytes())
        },
    )
    .await
}
#[tauri::command]
pub async fn entwicklerlauf_archiv_lesen(
    art: Dateiart,
    kurztitel: String,
) -> Result<Option<Vec<u8>>, String> {
    dateiarbeit_im_hintergrund(format!("Archiv lesen ({kurztitel})"), move |auftrag| {
        if !matches!(art, Dateiart::Konsolidiert | Dateiart::Original) {
            return Err("Keine Archivart.".into());
        }
        lesen(&auftrag, art, &kurztitel)
    })
    .await
}
#[tauri::command]
pub async fn entwicklerlauf_archiv_schreiben(
    art: Dateiart,
    kurztitel: String,
    inhalt: Vec<u8>,
) -> Result<(), String> {
    dateiarbeit_im_hintergrund(format!("Archiv schreiben ({kurztitel})"), move |auftrag| {
        if !matches!(art, Dateiart::Konsolidiert | Dateiart::Original) {
            return Err("Keine Archivart.".into());
        }
        schreiben(&auftrag, art, &kurztitel, &inhalt)
    })
    .await
}
#[tauri::command]
pub async fn entwicklerlauf_arbeitsdatei_loeschen(
    art: Dateiart,
    kurztitel: String,
) -> Result<(), String> {
    dateiarbeit_im_hintergrund(
        format!("Arbeitsdatei löschen ({kurztitel})"),
        move |auftrag| loeschen(&auftrag, art, &kurztitel),
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::super::tests::{dateiauftrag, Ordner};
    use super::*;

    fn dekodiere(name: &str) -> String {
        let mut bytes = Vec::new();
        let mut rest = name.as_bytes();
        while let Some((&erstes, danach)) = rest.split_first() {
            if erstes == b'%' {
                let hex = std::str::from_utf8(&rest[1..3]).unwrap();
                bytes.push(u8::from_str_radix(hex, 16).unwrap());
                rest = &rest[3..];
            } else {
                bytes.push(erstes);
                rest = danach;
            }
        }
        String::from_utf8(bytes).unwrap()
    }
    fn eu_quellen(o: &Ordner, name: &str) -> Auftrag {
        let dateien =
            format!(r#"{{"herkunft":"{name}","konsolidiert":"{name}","original":"{name}"}}"#);
        dateiauftrag(o, "quelldateien", "eu", &dateien)
    }
    #[test]
    fn fehlende_dateien_sind_kein_fehler_und_binaere_archive_bleiben_unveraendert() {
        let o = Ordner::neu();
        let a = eu_quellen(&o, "CON");
        assert_eq!(lesen(&a, Dateiart::Herkunft, "GG").unwrap(), None);
        loeschen(&a, Dateiart::Herkunft, "GG").unwrap();
        schreiben(&a, Dateiart::Herkunft, "GG", b"alt").unwrap();
        loeschen(&a, Dateiart::Herkunft, "GG").unwrap();
        assert_eq!(lesen(&a, Dateiart::Herkunft, "GG").unwrap(), None);
        let a = eu_quellen(&o, "Ä/%..");
        let bytes = [0, 255, 128, 42];
        for art in [Dateiart::Konsolidiert, Dateiart::Original] {
            schreiben(&a, art, "GG", b"alt").unwrap();
            schreiben(&a, art, "GG", &bytes).unwrap();
            assert_eq!(lesen(&a, art, "GG").unwrap(), Some(bytes.to_vec()));
            let (ordner, _) = ordner_und_endung(&a, art).unwrap();
            assert_eq!(fs::read_dir(ordner).unwrap().count(), 1);
        }
    }
    #[test]
    fn namensbildung_ist_fuer_alle_dateiarten_umkehrbar_und_begrenzt() {
        let o = Ordner::neu();
        for (normgeber, dateien) in [
            ("de-bund", r#"{"quelle":"GG","gesetzesxml":"GG"}"#),
            ("de-bw", r#"{"quelle":"GG","gesetzesxml":"GG"}"#),
            ("eu", r#"{"herkunft":"GG","gesetzesxml":"GG"}"#),
        ] {
            let a = dateiauftrag(&o, "gesetzesxml", normgeber, dateien);
            let arten = if normgeber == "eu" {
                vec![
                    Dateiart::Konsolidiert,
                    Dateiart::Original,
                    Dateiart::Herkunft,
                    Dateiart::Gesetzesxml,
                ]
            } else {
                vec![Dateiart::Quelle, Dateiart::Gesetzesxml]
            };
            for art in arten {
                for titel in [
                    "CON",
                    "con.txt",
                    "LPT¹",
                    "COM9",
                    "COM0",
                    "A. ",
                    "a\n?*<>:\"|b",
                    "Ä/CON\\..",
                    "a%2Fb",
                    "..",
                    "§12PflAFinV",
                ] {
                    let ziel = dateipfad(&a, art, titel).unwrap();
                    assert_eq!(
                        dekodiere(ziel.file_stem().unwrap().to_str().unwrap()),
                        titel
                    );
                    assert!(ziel.starts_with(&a.arbeitsdaten));
                }
                assert!(dateipfad(&a, art, &"a".repeat(256)).is_err());
                assert!(dateipfad(&a, art, " ").is_err());
            }
        }
    }
    #[cfg(unix)]
    #[test]
    fn lesen_schreiben_und_loeschen_verweigern_symlinks() {
        use std::os::unix::fs::symlink;
        let o = Ordner::neu();
        let fremd = Ordner::neu();
        let a = eu_quellen(&o, "A");
        for art in [
            Dateiart::Konsolidiert,
            Dateiart::Original,
            Dateiart::Herkunft,
        ] {
            let ziel = dateipfad(&a, art, "A").unwrap();
            fs::create_dir_all(ziel.parent().unwrap()).unwrap();
            let datei = fremd.0.join("fremd");
            fs::write(&datei, [255, 1]).unwrap();
            symlink(&datei, &ziel).unwrap();
            assert!(lesen(&a, art, "GG").is_err());
            assert!(schreiben(&a, art, "GG", &[128]).is_err());
            assert!(loeschen(&a, art, "GG").is_err());
            assert_eq!(fs::read(&datei).unwrap(), [255, 1]);
            fs::remove_file(ziel).unwrap();
            let (ordner, _) = ordner_und_endung(&a, art).unwrap();
            fs::remove_dir(&ordner).unwrap();
            symlink(&fremd.0, &ordner).unwrap();
            assert!(schreiben(&a, art, "GG", &[128]).is_err());
            assert!(loeschen(&a, art, "GG").is_err());
        }
    }
}

#[cfg(test)]
mod dateiauftragstests {
    use super::super::tests::Ordner;
    use super::*;

    fn dateiauftrag(o: &Ordner, normgeber: &str, dateien: &str) -> Auftrag {
        auftrag_mit_aktion(o, "gesetzesxml", normgeber, dateien)
    }
    fn auftrag_mit_aktion(o: &Ordner, aktion: &str, normgeber: &str, dateien: &str) -> Auftrag {
        super::super::tests::dateiauftrag(o, aktion, normgeber, dateien)
    }

    #[test]
    fn dateiauftrag_liest_zugeordnete_quellen_und_schreibt_nur_gesetzesxml() {
        let o = Ordner::neu();
        let a = dateiauftrag(&o, "de-bund", r#"{"quelle":"gg","gesetzesxml":"Gg"}"#);
        let quelle = o.0.join("arbeitsdaten/quelldateien/de-bund/gg.xml");
        fs::create_dir_all(quelle.parent().unwrap()).unwrap();
        fs::write(&quelle, "quelle").unwrap();
        assert_eq!(
            lesen(&a, Dateiart::Quelle, "GG").unwrap(),
            Some(b"quelle".to_vec())
        );
        schreiben(&a, Dateiart::Gesetzesxml, "GG", b"<gesetz/>").unwrap();
        assert_eq!(
            fs::read(o.0.join("arbeitsdaten/gesetzesxml/de-bund/Gg.xml")).unwrap(),
            b"<gesetz/>"
        );
        // Fremde Gesetze, Quellmutation und Löschen sind ausgeschlossen.
        assert!(lesen(&a, Dateiart::Quelle, "BGB").is_err());
        assert!(schreiben(&a, Dateiart::Gesetzesxml, "BGB", b"x").is_err());
        assert!(schreiben(&a, Dateiart::Quelle, "GG", b"x").is_err());
        assert!(loeschen(&a, Dateiart::Gesetzesxml, "GG").is_err());
        assert_eq!(fs::read(&quelle).unwrap(), b"quelle");
    }

    #[test]
    fn eu_dateiauftrag_liest_herkunft_und_archive_ohne_sie_zu_aendern() {
        let o = Ordner::neu();
        let a = dateiauftrag(
            &o,
            "eu",
            r#"{"herkunft":"GG","konsolidiert":"GG","gesetzesxml":"GG"}"#,
        );
        assert_eq!(lesen(&a, Dateiart::Herkunft, "GG").unwrap(), None);
        assert_eq!(lesen(&a, Dateiart::Konsolidiert, "GG").unwrap(), None);
        assert!(lesen(&a, Dateiart::Original, "GG").is_err());
        for art in [
            Dateiart::Herkunft,
            Dateiart::Konsolidiert,
            Dateiart::Original,
        ] {
            assert!(schreiben(&a, art, "GG", b"x").is_err());
        }
        assert!(loeschen(&a, Dateiart::Herkunft, "GG").is_err());
    }

    #[test]
    fn quelldateiauftrag_schreibt_nur_zugeordnete_quellen_und_nie_gesetzesxml() {
        let o = Ordner::neu();
        let a = auftrag_mit_aktion(&o, "quelldateien", "de-bw", r#"{"quelle":"gG"}"#);
        schreiben(&a, Dateiart::Quelle, "GG", b"<html/>").unwrap();
        assert_eq!(
            fs::read(o.0.join("arbeitsdaten/quelldateien/de-bw/gG.html")).unwrap(),
            b"<html/>"
        );
        assert!(schreiben(&a, Dateiart::Gesetzesxml, "GG", b"x").is_err());
        assert!(schreiben(&a, Dateiart::Quelle, "BGB", b"x").is_err());
        assert!(loeschen(&a, Dateiart::Gesetzesxml, "GG").is_err());
        assert!(loeschen(&a, Dateiart::Quelle, "GG").is_err());
        assert!(!o.0.join("arbeitsdaten/gesetzesxml").exists());
    }

    #[test]
    fn praefixauftrag_liest_nur_gesetzesxml_und_nennt_die_liste_des_normgebers() {
        let o = Ordner::neu();
        let a = auftrag_mit_aktion(&o, "praefixstrukturen", "de-bw", r#"{"gesetzesxml":"gG"}"#);
        let xml = o.0.join("arbeitsdaten/gesetzesxml/de-bw/gG.xml");
        fs::create_dir_all(xml.parent().unwrap()).unwrap();
        fs::write(&xml, "<gesetz/>").unwrap();
        assert_eq!(
            lesen(&a, Dateiart::Gesetzesxml, "GG").unwrap(),
            Some(b"<gesetz/>".to_vec())
        );
        assert_eq!(
            a.datei.as_deref(),
            Some(o.0.join("docs/daten/praefixstrukturen/de-bw.xml").as_path())
        );
        assert!(lesen(&a, Dateiart::Quelle, "GG").is_err());
        assert!(schreiben(&a, Dateiart::Gesetzesxml, "GG", b"x").is_err());
        assert!(schreiben(&a, Dateiart::Quelle, "GG", b"x").is_err());
        assert!(loeschen(&a, Dateiart::Gesetzesxml, "GG").is_err());
        assert_eq!(fs::read(&xml).unwrap(), b"<gesetz/>");
        // Andere Dateiaufträge haben keine Präfixliste.
        assert!(
            dateiauftrag(&o, "de-bund", r#"{"quelle":"GG","gesetzesxml":"GG"}"#)
                .datei
                .is_none()
        );
    }

    #[test]
    fn eu_quelldateiauftrag_ersetzt_gruppe_und_loescht_nur_herkunft() {
        let o = Ordner::neu();
        let a = auftrag_mit_aktion(
            &o,
            "quelldateien",
            "eu",
            r#"{"herkunft":"gg","konsolidiert":"GG","original":"GG"}"#,
        );
        let herkunft = o.0.join("arbeitsdaten/quelldateien/eu/herkunft/gg.json");
        fs::create_dir_all(herkunft.parent().unwrap()).unwrap();
        fs::write(&herkunft, "{}").unwrap();
        let xml = o.0.join("arbeitsdaten/gesetzesxml/eu/GG.xml");
        fs::create_dir_all(xml.parent().unwrap()).unwrap();
        fs::write(&xml, "<alt/>").unwrap();
        loeschen(&a, Dateiart::Herkunft, "GG").unwrap();
        assert!(!herkunft.exists());
        for art in [Dateiart::Konsolidiert, Dateiart::Original] {
            schreiben(&a, art, "GG", &[0, 255]).unwrap();
        }
        schreiben(&a, Dateiart::Herkunft, "GG", b"{}").unwrap();
        assert!(herkunft.exists());
        assert!(schreiben(&a, Dateiart::Gesetzesxml, "GG", b"x").is_err());
        assert!(loeschen(&a, Dateiart::Gesetzesxml, "GG").is_err());
        assert!(loeschen(&a, Dateiart::Original, "GG").is_err());
        assert_eq!(fs::read(&xml).unwrap(), b"<alt/>");
    }
}

#[cfg(test)]
mod befehlstests {
    use super::*;
    #[tokio::test]
    async fn alle_arbeitsdateibefehle_verweigern_ohne_entwicklungsauftrag() {
        assert!(
            entwicklerlauf_arbeitsdatei_lesen(Dateiart::Quelle, "GG".into())
                .await
                .is_err()
        );
        assert!(
            entwicklerlauf_arbeitsdatei_schreiben(Dateiart::Quelle, "GG".into(), "xml".into())
                .await
                .is_err()
        );
        assert!(entwicklerlauf_archiv_lesen(Dateiart::Original, "EU".into())
            .await
            .is_err());
        assert!(
            entwicklerlauf_archiv_schreiben(Dateiart::Original, "EU".into(), vec![255])
                .await
                .is_err()
        );
        assert!(
            entwicklerlauf_arbeitsdatei_loeschen(Dateiart::Gesetzesxml, "GG".into())
                .await
                .is_err()
        );
    }
}
