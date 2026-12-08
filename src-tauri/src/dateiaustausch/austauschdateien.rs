// Verwaltet die privaten Arbeitsdateien für Systemdialoge und die WebView.
use std::{
    fs::{File, OpenOptions},
    io::{self, Read, Seek, SeekFrom, Write},
    path::Path,
};
use tempfile::TempDir;

pub(super) const DOKUMENTGRENZE: u64 = 256 * 1024 * 1024;
pub(super) const AUSWAHLGRENZE: u64 = 512 * 1024 * 1024;
pub(super) const ABSCHNITTSGRENZE: usize = 256 * 1024;

pub(super) struct Arbeitsdateien {
    ordner: TempDir,
}

impl Arbeitsdateien {
    pub(super) fn anlegen(basis: &Path) -> io::Result<Self> {
        Ok(Self {
            ordner: tempfile::Builder::new()
                .prefix("vorgang-")
                .tempdir_in(basis)?,
        })
    }

    pub(super) fn pfad(&self) -> &Path {
        self.ordner.path()
    }

    pub(super) fn kennung(&self) -> &str {
        // Der Name stammt vollständig aus der ASCII-Vorlage von tempfile.
        self.pfad()
            .file_name()
            .and_then(|name| name.to_str())
            .expect("Temporärer Ordnername")
    }

    pub(super) fn freigeben(self) -> io::Result<()> {
        self.ordner.close()
    }

    pub(super) fn abschnitt_lesen(
        &self,
        nummer: usize,
        anzahl: usize,
        offset: u64,
        laenge: usize,
    ) -> io::Result<Vec<u8>> {
        if nummer >= anzahl || laenge > ABSCHNITTSGRENZE || offset > DOKUMENTGRENZE {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        let mut datei = File::open(self.pfad().join(nummer.to_string()))?;
        datei.seek(SeekFrom::Start(offset))?;
        let mut daten = Vec::with_capacity(laenge);
        datei.take(laenge as u64).read_to_end(&mut daten)?;
        Ok(daten)
    }

    pub(super) fn export_anlegen(&self, name: &str) -> io::Result<()> {
        if name.len() > 240
            || name.chars().any(|zeichen| {
                zeichen.is_control() || matches!(zeichen, '/' | '\\' | ':' | '\u{202e}')
            })
            || !(name.ends_with(".xml") || name.ends_with(".zip"))
            || name.starts_with('.')
        {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        File::create_new(self.pfad().join(name))?;
        Ok(())
    }

    pub(super) fn export_ergaenzen(&self, name: &str, daten: &[u8]) -> io::Result<()> {
        if daten.len() > ABSCHNITTSGRENZE {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        let mut datei = OpenOptions::new()
            .append(true)
            .open(self.pfad().join(name))?;
        if datei.metadata()?.len().saturating_add(daten.len() as u64) > DOKUMENTGRENZE {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        datei.write_all(daten)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn liest_nur_zugeordnete_abschnitte_und_bereinigt_beim_freigeben() -> io::Result<()> {
        let basis = tempfile::tempdir()?;
        let auswahl = Arbeitsdateien::anlegen(basis.path())?;
        let zweite = Arbeitsdateien::anlegen(basis.path())?;
        assert_ne!(auswahl.kennung(), zweite.kennung());
        let verzeichnis = auswahl.pfad().to_owned();
        fs::write(verzeichnis.join("0"), b"abcdef")?;
        fs::write(verzeichnis.join("1"), b"nicht zugeordnet")?;
        assert_eq!(auswahl.abschnitt_lesen(0, 1, 2, 3)?, b"cde");
        assert_eq!(auswahl.abschnitt_lesen(0, 1, 6, 3)?, b"");
        assert!(auswahl.abschnitt_lesen(1, 1, 0, 3).is_err());
        assert!(auswahl
            .abschnitt_lesen(0, 1, 0, ABSCHNITTSGRENZE + 1)
            .is_err());
        auswahl.freigeben()?;
        assert!(!verzeichnis.exists());
        assert!(zweite.pfad().exists());
        Ok(())
    }

    #[test]
    fn export_erlaubt_xml_und_zip_innerhalb_des_arbeitsordners() -> io::Result<()> {
        let basis = tempfile::tempdir()?;
        let export = Arbeitsdateien::anlegen(basis.path())?;
        for name in [
            "../fremd.xml",
            "/absolut.zip",
            "a\\b.xml",
            "a\n.xml",
            "a.txt",
            ".xml",
        ] {
            assert!(export.export_anlegen(name).is_err(), "{name}");
        }
        export.export_anlegen("Gesetze und Markierungen.zip")?;
        export.export_anlegen("Änderung.xml")?;
        export.export_ergaenzen("Änderung.xml", b"erste")?;
        export.export_ergaenzen("Änderung.xml", b" zweite")?;
        assert_eq!(
            fs::read(export.pfad().join("Änderung.xml"))?,
            b"erste zweite"
        );
        assert!(export.export_anlegen("Änderung.xml").is_err());
        Ok(())
    }

    #[test]
    fn export_ueberschreitet_weder_abschnittsgrenze_noch_gesamtgrenze() -> io::Result<()> {
        let basis = tempfile::tempdir()?;
        let export = Arbeitsdateien::anlegen(basis.path())?;
        let name = "Sammlung.zip";
        export.export_anlegen(name)?;
        assert!(export
            .export_ergaenzen(name, &vec![0; ABSCHNITTSGRENZE + 1])
            .is_err());

        let pfad = export.pfad().join(name);
        let datei = OpenOptions::new().write(true).open(&pfad)?;
        datei.set_len(DOKUMENTGRENZE - 1)?;
        export.export_ergaenzen(name, b"x")?;
        assert!(export.export_ergaenzen(name, b"y").is_err());
        assert_eq!(datei.metadata()?.len(), DOKUMENTGRENZE);
        drop(datei);
        drop(export);
        assert!(!pfad.exists());
        Ok(())
    }
}
