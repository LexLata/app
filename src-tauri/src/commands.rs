// commands.rs
// Ordnet die nativen Commands nach Datei-I/O, Fensterzustand und Import.
// Typen und Fenster-Helfer bleiben für bestehende Rust-Aufrufstellen verfügbar.

// App-Update (Updater-Plugin) nur am Desktop.
#[cfg(desktop)]
pub(crate) mod app_update;
pub(crate) mod app_vorgang;
pub(crate) mod datei_io;
// Datenordnerpfad (alle Plattformen); Öffnen im Dateimanager nur am Desktop.
pub(crate) mod datenordner;
pub(crate) mod fensteranfragen;
pub(crate) mod import;

#[cfg(target_os = "macos")]
pub use fensteranfragen::effektiv_keine_fenster_offen;
pub use fensteranfragen::{
    KommentarKontexte, LetzterTabAnfrage, TabUebertragungen, VerweismarkierungKontexte,
};
pub use import::{GesetzVorgangsSperre, ImportAktualisierungVorgaenge};

pub(crate) mod datei_sperre;
pub use datei_sperre::DateiSperren;

// Entwicklerlauf: nur im Entwicklungsbau übersetzt.
#[cfg(all(desktop, debug_assertions))]
pub(crate) mod entwicklerlauf;

pub(crate) mod startaufgaben;
pub(crate) mod ueber;
