// Rust-Seite des nativen Landesrecht-Plugins. Auf iOS bindet sie die
// Einstiegsfunktion des Swift-Pakets (ios/sources/LandesrechtPlugin.swift)
// ein; Android registriert die App direkt über den Klassennamen
// (org.lexlata.landesrecht.LandesrechtPlugin, siehe
// src-tauri/src/landesrecht_import/mobil.rs). Auf Android stellt die Crate
// nur das Library-Modul unter android/ für den Gradle-Build bereit.

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_lexlata_landesrecht);

/// Registriert das Swift-Plugin bei der übergebenen Plugin-API.
#[cfg(target_os = "ios")]
pub fn registriere_ios<R: tauri::Runtime, C: serde::de::DeserializeOwned>(
    api: &tauri::plugin::PluginApi<R, C>,
) -> Result<tauri::plugin::PluginHandle<R>, tauri::plugin::mobile::PluginInvokeError> {
    api.register_ios_plugin(init_plugin_lexlata_landesrecht)
}
