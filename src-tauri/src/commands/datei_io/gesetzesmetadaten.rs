// Schreibt ausschließlich die Zeitstempel im Kopf einer vorhandenen Gesetzesdatei.

use super::{atomar_in_basis_schreiben, pruefe_eltern_ohne_symbolische_links};
use quick_xml::{events::Event, Reader};
use std::fs;
use std::ops::Range;
use std::path::Path;
use std::time::SystemTime;

const ZEITFELDER: [&str; 2] = ["quellabrufzeit", "letzteNeuerung"];

struct Zeitfeld {
    element: Range<usize>,
    wert: Range<usize>,
}

fn zeitfelder(xml: &str) -> Result<[Option<Zeitfeld>; 2], String> {
    let fehler = || "Ungültige Zeitstempelelemente im GesetzesXML.".to_string();
    let mut reader = Reader::from_str(xml);
    let mut stapel = Vec::new();
    let mut wurzel = false;
    let mut infos = false;
    let mut offen = None;
    let mut felder = [None, None];
    loop {
        let start = reader.buffer_position() as usize;
        let event = reader.read_event().map_err(|_| fehler())?;
        let ende = reader.buffer_position() as usize;
        match event {
            Event::Start(ref e) | Event::Empty(ref e) => {
                let name = e.name().as_ref().to_string();
                if offen.is_some() {
                    return Err(fehler());
                }
                for attribut in e.attributes() {
                    attribut.map_err(|_| fehler())?;
                }
                if stapel.is_empty() {
                    if wurzel || name != "gesetz" {
                        return Err(fehler());
                    }
                    wurzel = true;
                }
                if stapel == ["gesetz"] && name == "infos" {
                    if infos || matches!(event, Event::Empty(_)) {
                        return Err(fehler());
                    }
                    infos = true;
                }
                if let Some(index) = ZEITFELDER.iter().position(|feld| *feld == name) {
                    if stapel != ["gesetz", "infos"]
                        || felder[index].is_some()
                        || e.attributes().next().is_some()
                    {
                        return Err(fehler());
                    }
                    if matches!(event, Event::Empty(_)) {
                        felder[index] = Some(Zeitfeld {
                            element: start..ende,
                            wert: ende..ende,
                        });
                    } else {
                        offen = Some((index, start, ende));
                    }
                }
                if matches!(event, Event::Start(_)) {
                    stapel.push(name);
                }
            }
            Event::End(_) => {
                if stapel.pop().is_none() {
                    return Err(fehler());
                }
                if let Some((index, element_start, wert_start)) = offen.take() {
                    felder[index] = Some(Zeitfeld {
                        element: element_start..ende,
                        wert: wert_start..start,
                    });
                }
            }
            Event::Text(text) => {
                if stapel.is_empty() && !text.as_ref().bytes().all(|b| b.is_ascii_whitespace()) {
                    return Err(fehler());
                }
            }
            Event::GeneralRef(_) | Event::CData(_) if offen.is_some() => {}
            Event::Eof => break,
            Event::DocType(_) => return Err(fehler()),
            _ if offen.is_some() => return Err(fehler()),
            _ => {}
        }
    }
    if !stapel.is_empty() || !wurzel || !infos {
        return Err(fehler());
    }
    Ok(felder)
}

fn ohne_zeitfelder(xml: &str, felder: &[Option<Zeitfeld>; 2]) -> String {
    let mut bereiche: Vec<_> = felder.iter().flatten().map(|feld| &feld.element).collect();
    bereiche.sort_unstable_by_key(|bereich| bereich.start);
    let mut text = String::new();
    let mut start = 0;
    for bereich in bereiche {
        text.push_str(&xml[start..bereich.start]);
        start = bereich.end;
    }
    text.push_str(&xml[start..]);
    text
}

// Gregorianischer Kalender. Jedes vierte Jahr, außer volle Jahrhunderte ohne 400er-Teilung.
fn tage_vor_jahr(jahr: i64) -> i64 {
    let vollendete_jahre = jahr - 1;
    365 * vollendete_jahre + vollendete_jahre / 4 - vollendete_jahre / 100 + vollendete_jahre / 400
}

/// Die App duldet Zeitangaben bis 1 Stunde nach der lokalen Uhr; gleicher Wert wie
/// `APP_UHRTOLERANZ_MS` im Datenbankvertrag der App.
const UHRTOLERANZ_SEKUNDEN: i64 = 3_600;

fn bestaetigter_zeitstempel(wert: &str) -> Option<i64> {
    let bytes = wert.as_bytes();
    if bytes.len() != 20
        || !bytes
            .iter()
            .enumerate()
            .all(|(index, zeichen)| match index {
                4 | 7 => *zeichen == b'-',
                10 => *zeichen == b'T',
                13 | 16 => *zeichen == b':',
                19 => *zeichen == b'Z',
                _ => zeichen.is_ascii_digit(),
            })
    {
        return None;
    }
    let jahr: i64 = wert[..4].parse().ok()?;
    let monat: usize = wert[5..7].parse().ok()?;
    let tag: i64 = wert[8..10].parse().ok()?;
    let stunde: i64 = wert[11..13].parse().ok()?;
    let minute: i64 = wert[14..16].parse().ok()?;
    let sekunde: i64 = wert[17..19].parse().ok()?;
    let schaltjahr = jahr % 4 == 0 && (jahr % 100 != 0 || jahr % 400 == 0);
    let tage_im_monat = [
        31,
        28 + i64::from(schaltjahr),
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
    ];
    let monatsindex = monat.checked_sub(1)?;
    if jahr == 0
        || !(1..=*tage_im_monat.get(monatsindex)?).contains(&tag)
        || stunde > 23
        || minute > 59
        || sekunde > 59
    {
        return None;
    }
    let tage = tage_vor_jahr(jahr) - tage_vor_jahr(1970)
        + tage_im_monat[..monatsindex].iter().sum::<i64>()
        + tag
        - 1;
    let zeit = tage * 86_400 + stunde * 3_600 + minute * 60 + sekunde;
    let seit_epoch = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .ok()?;
    (zeit <= i64::try_from(seit_epoch.as_secs()).ok()? + UHRTOLERANZ_SEKUNDEN).then_some(zeit)
}

pub(super) fn aktualisiere_gesetzesmetadaten_in_basis(
    basis: &Path,
    pfad: &Path,
    erwartet: &str,
    neu: &str,
) -> Result<(), String> {
    pruefe_eltern_ohne_symbolische_links(basis, pfad)?;
    let ziel = basis.join(pfad);
    let metadaten = fs::symlink_metadata(&ziel).map_err(|e| e.to_string())?;
    if !metadaten.is_file() || metadaten.file_type().is_symlink() {
        return Err("Die Metadatenaktualisierung benötigt eine reguläre Gesetzesdatei.".into());
    }
    let alt = fs::read_to_string(ziel).map_err(|e| e.to_string())?;
    if alt != erwartet {
        return Err("Die Gesetzesdatei wurde seit der Prüfung verändert.".into());
    }
    let alte_felder = zeitfelder(&alt)?;
    let neue_felder = zeitfelder(neu)?;
    if ohne_zeitfelder(&alt, &alte_felder) != ohne_zeitfelder(neu, &neue_felder)
        || alte_felder
            .iter()
            .zip(&neue_felder)
            .any(|(alt, neu)| alt.is_some() && neu.is_none())
    {
        return Err(
            "Die Metadatenaktualisierung darf nur Zeitstempel ersetzen oder ergänzen.".into(),
        );
    }
    let [quellabrufzeit, letzte_neuerung] = neue_felder.map(|feld| {
        feld.map(|feld| {
            bestaetigter_zeitstempel(&neu[feld.wert])
                .ok_or_else(|| "Ungültiger neuer Gesetzeszeitstempel.".to_string())
        })
        .transpose()
    });
    let quellabrufzeit = quellabrufzeit?.ok_or("Die neue Quellabrufzeit fehlt.")?;
    if letzte_neuerung?.is_some_and(|neuerung| neuerung > quellabrufzeit) {
        return Err("Die letzte Neuerung liegt nach der Quellabrufzeit.".into());
    }
    if alt == neu {
        return Ok(());
    }
    atomar_in_basis_schreiben(basis, pfad, neu)
}

#[cfg(test)]
mod tests {
    use super::super::tests::TestOrdner;
    use super::*;

    const PFAD: &str = "gesetze/BGB.xml";
    const Q: &str = "<quellabrufzeit>2025-01-02T00:00:00Z</quellabrufzeit>";
    const N: &str = "<letzteNeuerung>2025-01-01T00:00:00Z</letzteNeuerung>";

    fn gesetz(kopf: &str) -> String {
        format!(
            r#"<gesetz version="1"><infos><kurztitel>BGB</kurztitel><normgeber>de-bund</normgeber>{kopf}<importweg>direkt</importweg></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text><absatz>Text</absatz></text></norm></inhalt></gesetz>"#
        )
    }

    fn bestand(xml: &str) -> TestOrdner {
        let ordner = TestOrdner::neu();
        fs::create_dir(ordner.0.join("gesetze")).unwrap();
        fs::write(ordner.0.join(PFAD), xml).unwrap();
        ordner
    }

    #[test]
    fn ersetzt_und_ergaenzt_zeitstempel_ohne_andere_bytes_zu_aendern() {
        for (alt, neu) in [
            (Q.to_string(), Q.replace("2025-01-02", "2000-02-29")),
            (Q.to_string(), Q.replace("02T", "03T")),
            (format!("{Q}{N}"), format!("{}{N}", Q.replace("02T", "03T"))),
            (
                format!("{Q}{N}"),
                format!("{}{}", Q.replace("02T", "04T"), N.replace("01T", "03T")),
            ),
            (String::new(), format!("{Q}{N}")),
            (Q.to_string(), format!("{Q}{N}")),
            (
                "<quellabrufzeit/><letzteNeuerung>ungültig&amp;leer</letzteNeuerung>".to_string(),
                format!("{Q}{N}"),
            ),
        ] {
            let alt = gesetz(&alt);
            let neu = gesetz(&neu);
            let ordner = bestand(&alt);
            aktualisiere_gesetzesmetadaten_in_basis(&ordner.0, Path::new(PFAD), &alt, &neu)
                .unwrap();
            assert_eq!(fs::read_to_string(ordner.0.join(PFAD)).unwrap(), neu);
        }
    }

    #[test]
    fn verweigert_fremde_aenderungen_und_ungueltige_zeitfelder() {
        let alt = gesetz(&format!("{Q}{N}"));
        let ordner = bestand(&alt);
        for neu in [
            alt.replace("BGB", "ZPO"),
            alt.replace("Text", "Anderer Text"),
            alt.replace("direkt", "datenbank"),
            gesetz(&format!("{Q}{N}{N}")),
            alt.replace("Text", Q),
            alt.replace(Q, &format!("<quellabrufzeit>{N}</quellabrufzeit>")),
            alt.replace(Q, ""),
            alt.replace(N, ""),
            alt.replace("2025-01-02", "2025-02-30"),
            alt.replace("2025-01-01", "1900-02-29"),
            alt.replace("2025-01-02", "9999-01-02"),
            alt.replace("2025-01-02", "2024-01-02"),
            alt.replace("00:00:00Z", "00:00:00.001Z"),
        ] {
            assert!(aktualisiere_gesetzesmetadaten_in_basis(
                &ordner.0,
                Path::new(PFAD),
                &alt,
                &neu,
            )
            .is_err());
            assert_eq!(fs::read_to_string(ordner.0.join(PFAD)).unwrap(), alt);
        }
        let anderer_bestand = alt.replace("Text", "Anderer Text");
        fs::write(ordner.0.join(PFAD), &anderer_bestand).unwrap();
        assert!(
            aktualisiere_gesetzesmetadaten_in_basis(&ordner.0, Path::new(PFAD), &alt, &alt,)
                .is_err()
        );
        assert_eq!(
            fs::read_to_string(ordner.0.join(PFAD)).unwrap(),
            anderer_bestand
        );

        for falsch in [gesetz(&format!("{Q}{Q}")), gesetz("").replace("Text", N)] {
            fs::write(ordner.0.join(PFAD), &falsch).unwrap();
            assert!(aktualisiere_gesetzesmetadaten_in_basis(
                &ordner.0,
                Path::new(PFAD),
                &falsch,
                &alt,
            )
            .is_err());
            assert_eq!(fs::read_to_string(ordner.0.join(PFAD)).unwrap(), falsch);
        }
    }

    /// UTC-Zeitstempel `sekunden` nach jetzt im Format JJJJ-MM-TTTHH:MM:SSZ.
    fn zeitstempel_ab_jetzt(sekunden: i64) -> String {
        let jetzt = SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64;
        let zeit = jetzt + sekunden;
        let (tage, rest) = (zeit.div_euclid(86_400), zeit.rem_euclid(86_400));
        // Tage seit 1970 in ein gregorianisches Datum (Verfahren nach H. Hinnant).
        let z = tage + 719_468;
        let era = z.div_euclid(146_097);
        let doe = z - era * 146_097;
        let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let tag = doy - (153 * mp + 2) / 5 + 1;
        let monat = if mp < 10 { mp + 3 } else { mp - 9 };
        let jahr = yoe + era * 400 + i64::from(monat <= 2);
        format!(
            "{jahr:04}-{monat:02}-{tag:02}T{:02}:{:02}:{:02}Z",
            rest / 3_600,
            rest % 3_600 / 60,
            rest % 60
        )
    }

    #[test]
    fn duldet_zeitstempel_bis_eine_stunde_nach_der_lokalen_uhr() {
        let alt = gesetz(&format!("{Q}{N}"));
        let mit_q = |q: String| alt.replace("2025-01-02T00:00:00Z", &q);
        let ordner = bestand(&alt);
        let spaeter = mit_q(zeitstempel_ab_jetzt(61 * 60));
        assert!(aktualisiere_gesetzesmetadaten_in_basis(
            &ordner.0,
            Path::new(PFAD),
            &alt,
            &spaeter
        )
        .is_err());
        assert_eq!(fs::read_to_string(ordner.0.join(PFAD)).unwrap(), alt);
        let geduldet = mit_q(zeitstempel_ab_jetzt(59 * 60));
        aktualisiere_gesetzesmetadaten_in_basis(&ordner.0, Path::new(PFAD), &alt, &geduldet)
            .unwrap();
        assert_eq!(fs::read_to_string(ordner.0.join(PFAD)).unwrap(), geduldet);
    }

    #[cfg(unix)]
    #[test]
    fn aendert_keine_symbolischen_links_und_keine_fehlenden_dateien() {
        use std::os::unix::fs::symlink;
        let alt = gesetz(Q);
        let ordner = bestand(&alt);
        let neu = gesetz(&format!("{Q}{N}"));
        let ziel = ordner.0.join("gesetze/Link.xml");
        symlink(ordner.0.join(PFAD), &ziel).unwrap();
        for pfad in ["gesetze/Link.xml", "gesetze/Fehlt.xml"] {
            assert!(aktualisiere_gesetzesmetadaten_in_basis(
                &ordner.0,
                Path::new(pfad),
                &alt,
                &neu,
            )
            .is_err());
        }
        assert!(fs::symlink_metadata(ziel).unwrap().is_symlink());
        assert_eq!(fs::read_to_string(ordner.0.join(PFAD)).unwrap(), alt);
    }
}
