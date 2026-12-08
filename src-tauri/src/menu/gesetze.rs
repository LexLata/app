// Baut das Gesetzesmenü samt seinen Registry-Einträgen.
use super::icons::icon;
use tauri::menu::{IconMenuItem, PredefinedMenuItem, Submenu};

pub(super) fn gesetze(
    handle: &tauri::AppHandle,
    dunkel: bool,
    menu_item_registry: &mut std::collections::HashMap<&'static str, IconMenuItem<tauri::Wry>>,
) -> tauri::Result<Submenu<tauri::Wry>> {
    let gesetz_info_item = IconMenuItem::with_id(
        handle,
        "gesetz-info",
        "Informationen zum geöffneten Gesetz",
        true,
        Some(icon("gesetz-info", dunkel, true)),
        crate::tastenkuerzel::accelerator("gesetz-info"),
    )?;
    let geoeffnetes_gesetz_aktualisieren_item = IconMenuItem::with_id(
        handle,
        "geoeffnetes-gesetz-aktualisieren",
        "Geöffnetes Gesetz aktualisieren",
        false,
        Some(icon("geoeffnetes-gesetz-aktualisieren", dunkel, false)),
        None::<&str>,
    )?;
    let gesetze_aktualisieren_item = IconMenuItem::with_id(
        handle,
        "gesetze-aktualisieren",
        "Gesetze aktualisieren",
        true,
        Some(icon("gesetze-aktualisieren", dunkel, true)),
        crate::tastenkuerzel::accelerator("gesetze-aktualisieren"),
    )?;
    let gesetzesuebersicht_item = IconMenuItem::with_id(
        handle,
        "gesetzesuebersicht",
        "Gesetze verwalten",
        true,
        Some(icon("gesetzesuebersicht", dunkel, true)),
        crate::tastenkuerzel::accelerator("gesetzesuebersicht"),
    )?;
    let importindizes_aktualisieren_item = IconMenuItem::with_id(
        handle,
        "gesetzesindizes-aktualisieren",
        "Importindizes aktualisieren",
        true,
        Some(icon("gesetzesindizes-aktualisieren", dunkel, true)),
        None::<&str>,
    )?;
    let gesetzesschrift_vergroessern_item = IconMenuItem::with_id(
        handle,
        "gesetzesschrift-vergroessern",
        "Gesetzesschrift vergrößern",
        false,
        Some(icon("gesetzesschrift-vergroessern", dunkel, false)),
        None::<&str>,
    )?;
    let gesetzesschrift_verkleinern_item = IconMenuItem::with_id(
        handle,
        "gesetzesschrift-verkleinern",
        "Gesetzesschrift verkleinern",
        false,
        Some(icon("gesetzesschrift-verkleinern", dunkel, false)),
        None::<&str>,
    )?;
    let gesetzesschrift_zuruecksetzen_item = IconMenuItem::with_id(
        handle,
        "gesetzesschrift-zuruecksetzen",
        "Gesetzesschrift zurücksetzen",
        true,
        Some(icon("gesetzesschrift-zuruecksetzen", dunkel, true)),
        None::<&str>,
    )?;
    let gesetze_menu = Submenu::with_items(
        handle,
        "Gesetze",
        true,
        &[
            &gesetz_info_item,
            &geoeffnetes_gesetz_aktualisieren_item,
            &PredefinedMenuItem::separator(handle)?,
            &gesetze_aktualisieren_item,
            &gesetzesuebersicht_item,
            &importindizes_aktualisieren_item,
            &PredefinedMenuItem::separator(handle)?,
            &gesetzesschrift_vergroessern_item,
            &gesetzesschrift_verkleinern_item,
            &gesetzesschrift_zuruecksetzen_item,
        ],
    )?;

    menu_item_registry.insert("gesetz-info", gesetz_info_item);
    menu_item_registry.insert(
        "geoeffnetes-gesetz-aktualisieren",
        geoeffnetes_gesetz_aktualisieren_item,
    );
    menu_item_registry.insert("gesetze-aktualisieren", gesetze_aktualisieren_item);
    menu_item_registry.insert("gesetzesuebersicht", gesetzesuebersicht_item);
    menu_item_registry.insert(
        "gesetzesindizes-aktualisieren",
        importindizes_aktualisieren_item,
    );
    menu_item_registry.insert(
        "gesetzesschrift-vergroessern",
        gesetzesschrift_vergroessern_item,
    );
    menu_item_registry.insert(
        "gesetzesschrift-verkleinern",
        gesetzesschrift_verkleinern_item,
    );
    menu_item_registry.insert(
        "gesetzesschrift-zuruecksetzen",
        gesetzesschrift_zuruecksetzen_item,
    );
    Ok(gesetze_menu)
}
