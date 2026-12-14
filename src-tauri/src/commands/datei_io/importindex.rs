// Prüft nach einem Lesefehler, ob ein lokaler Importindex tatsächlich fehlt.
use super::{mit_datei_io_sperre, pruefe_eltern_ohne_symbolische_links, validiere_relativen_pfad};
use std::fs;
use std::path::Path;

fn importindex_existiert_in_basis(basis: &Path, relativer_pfad: &str) -> Result<bool, String> {
    if !matches!(
        relativer_pfad,
        "importindizes/de-bund.xml" | "importindizes/de-bw.xml" | "importindizes/eu.xml"
    ) {
        return Err("Der Pfad bezeichnet keinen lokalen Importindex.".to_string());
    }
    let pfad = validiere_relativen_pfad(relativer_pfad)?;
    pruefe_eltern_ohne_symbolische_links(basis, &pfad)?;
    match fs::symlink_metadata(basis.join(pfad)) {
        Ok(metadaten) if metadaten.is_file() && !metadaten.file_type().is_symlink() => Ok(true),
        Ok(_) => Err("Der lokale Importindex ist keine reguläre Datei.".to_string()),
        Err(fehler) if fehler.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(fehler) => Err(format!("Importindex konnte nicht geprüft werden: {fehler}")),
    }
}

#[tauri::command]
pub async fn importindex_existiert(
    app: tauri::AppHandle,
    relativer_pfad: String,
) -> Result<bool, String> {
    let basis = crate::app_daten_basis_pfad(&app).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        mit_datei_io_sperre(|| importindex_existiert_in_basis(&basis, &relativer_pfad))
    })
    .await
    .map_err(|fehler| fehler.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    const PFAD: &str = "importindizes/de-bund.xml";

    #[test]
    fn unterscheidet_fehlenden_bestand_datei_und_falschen_pfad() {
        let basis = tempfile::tempdir().unwrap();
        assert!(!importindex_existiert_in_basis(basis.path(), PFAD).unwrap());
        fs::create_dir(basis.path().join("importindizes")).unwrap();
        assert!(!importindex_existiert_in_basis(basis.path(), PFAD).unwrap());
        fs::write(basis.path().join(PFAD), "<importindex/>").unwrap();
        assert!(importindex_existiert_in_basis(basis.path(), PFAD).unwrap());
        assert!(importindex_existiert_in_basis(basis.path(), "einstellungen.xml").is_err());
    }

    #[cfg(unix)]
    #[test]
    fn lehnt_symbolische_links_im_indexpfad_auch_ohne_zieldatei_ab() {
        use std::os::unix::fs::symlink;

        let basis = tempfile::tempdir().unwrap();
        let unterordner = basis.path().join("importindizes");
        symlink(basis.path().join("fehlt"), &unterordner).unwrap();
        assert!(importindex_existiert_in_basis(basis.path(), PFAD).is_err());
        fs::remove_file(&unterordner).unwrap();
        fs::create_dir(&unterordner).unwrap();
        symlink(basis.path().join("fehlt"), basis.path().join(PFAD)).unwrap();
        assert!(importindex_existiert_in_basis(basis.path(), PFAD).is_err());
    }
}
