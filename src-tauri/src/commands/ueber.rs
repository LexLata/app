// Öffnet ausschließlich die drei festgelegten Adressen aus Über LexLata.
use tauri_plugin_opener::OpenerExt;

fn erlaubtes_ziel(url: &str) -> bool {
    matches!(
        url,
        "https://lexlata.org" | "https://github.com/LexLata/app" | "mailto:lexlata@mailbox.org"
    )
}

#[tauri::command]
pub async fn ueber_link_oeffnen<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    url: String,
) -> Result<(), String> {
    if !erlaubtes_ziel(&url) {
        return Err("Diese Adresse darf nicht geöffnet werden.".to_string());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|fehler| fehler.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fremde_adressen_sind_nicht_erlaubt() {
        for url in [
            "https://example.org",
            "mailto:test@example.org",
            "file:///tmp/test",
            "javascript:alert(1)",
        ] {
            assert!(!erlaubtes_ziel(url));
        }
    }
}
