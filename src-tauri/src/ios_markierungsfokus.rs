// Startet den Anfangsfokus eines Markierungsformulars über die öffentliche WKWebView-API.

#[tauri::command]
pub fn ios_markierungsfeld_fokussieren(
    webview: tauri::Webview,
    kennung: String,
) -> Result<(), String> {
    let kennung = serde_json::Value::String(kennung);
    webview
        .eval(format!(
            "window.dispatchEvent(new CustomEvent('lexlata-ios-markierungsfokus', {{ detail: {kennung} }}));"
        ))
        .map_err(|fehler| fehler.to_string())
}
