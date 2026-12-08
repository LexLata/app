// Build-Skript des Landesrecht-Plugins: tauri-plugin kopiert die Tauri-API in
// die nativen Projekte und meldet sie der App – das Swift-Paket unter ios/
// wird beim iOS-Build gelinkt, das Android-Modul unter android/ trägt die
// Tauri-CLI in tauri.settings.gradle und app/tauri.build.gradle.kts ein.
// Das Plugin hat keine JS-Befehle; es wird nur aus Rust aufgerufen.
fn main() {
    tauri_plugin::Builder::new(&[])
        .ios_path("ios")
        .android_path("android")
        .build();
}
