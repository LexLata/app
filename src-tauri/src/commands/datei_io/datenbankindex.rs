// AppData-Zugriff auf den Datenbankindex mit eindeutiger Behandlung fehlender Dateien.
use super::{atomar_in_basis_schreiben, mit_datei_io_sperre, pruefe_eltern_ohne_symbolische_links};
use std::fs;
use std::io::ErrorKind;
use std::path::Path;

const DATEI: &str = "datenbankindex.xml";

fn lies_index_in_basis(basis: &Path) -> Result<Option<String>, String> {
    let pfad = Path::new(DATEI);
    pruefe_eltern_ohne_symbolische_links(basis, pfad)?;
    let datei = basis.join(pfad);
    match fs::symlink_metadata(&datei) {
        Ok(metadaten) if metadaten.is_file() => fs::read_to_string(datei)
            .map(Some)
            .map_err(|fehler| fehler.to_string()),
        Ok(_) => Err("Der gespeicherte Datenbankindex ist keine reguläre Datei.".into()),
        Err(fehler) if fehler.kind() == ErrorKind::NotFound => Ok(None),
        Err(fehler) => Err(fehler.to_string()),
    }
}

#[tauri::command]
pub async fn datenbankindex_lesen(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let basis = crate::app_daten_basis_pfad(&app).map_err(|fehler| fehler.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        mit_datei_io_sperre(|| lies_index_in_basis(&basis))
    })
    .await
    .map_err(|fehler| fehler.to_string())?
}

/// Der Aufrufer hält die appweite Indexabrufsperre bis zum Ergebnis.
pub(crate) fn speichere_datenbankindex(app: &tauri::AppHandle, xml: &str) -> Result<(), String> {
    let basis = crate::app_daten_basis_pfad(app).map_err(|fehler| fehler.to_string())?;
    mit_datei_io_sperre(|| schreibe_index_in_basis(&basis, xml))
}

fn schreibe_index_in_basis(basis: &Path, xml: &str) -> Result<(), String> {
    let pfad = Path::new(DATEI);
    pruefe_eltern_ohne_symbolische_links(basis, pfad)?;
    fs::create_dir_all(basis).map_err(|fehler| fehler.to_string())?;
    atomar_in_basis_schreiben(basis, pfad, xml)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ersetzt_index_atomar_und_liest_ohne_vorgangszustand() {
        let temp = tempfile::tempdir().unwrap();
        let basis = temp.path().join("AppData");
        assert_eq!(lies_index_in_basis(&basis).unwrap(), None);
        schreibe_index_in_basis(&basis, "<datenbankindex version='1'/>").unwrap();
        schreibe_index_in_basis(
            &basis,
            "<datenbankindex version='1'><inhalt/></datenbankindex>",
        )
        .unwrap();
        assert_eq!(
            lies_index_in_basis(&basis).unwrap().as_deref(),
            Some("<datenbankindex version='1'><inhalt/></datenbankindex>")
        );
        assert_eq!(fs::read_dir(&basis).unwrap().count(), 1);
    }

    #[test]
    fn meldet_unlesbaren_index_als_fehler() {
        let temp = tempfile::tempdir().unwrap();
        fs::create_dir(temp.path().join(DATEI)).unwrap();
        assert!(lies_index_in_basis(temp.path()).is_err());
    }
}
