// fenster/fensterbau.rs
//
// Reserviert ein Fensterlabel für die Dauer eines nativen Fensterbaus.
// Fenstererzeugende Commands laufen außerhalb des Hauptthreads (Windows:
// sonst Deadlock mit WebView2) und können deshalb gleichzeitig eintreffen.
// Tauri prüft ein Label vor dem Bau, trägt das Fenster aber erst danach ein;
// ohne Reservierung könnten zwei Aufrufe dasselbe Label doppelt bauen.
// Die Sperre gilt nur für das kurze Reservieren und Freigeben, nie über build().

use std::collections::HashSet;
use std::sync::Mutex;

#[derive(Default)]
pub struct FensterImBau(Mutex<HashSet<String>>);

/// Gibt das Label beim Verlassen frei – nach Erfolg wie nach Baufehler.
pub(crate) struct Fensterbau<'a> {
    im_bau: &'a FensterImBau,
    label: String,
}

impl FensterImBau {
    /// `None`, solange bereits ein Bau mit diesem Label läuft. Erst nach der
    /// Reservierung auf ein vorhandenes Fenster prüfen: Ein laufender Bau ist
    /// mit seiner Rückkehr in Tauris Fensterliste eingetragen.
    pub(crate) fn reservieren(&self, label: &str) -> Option<Fensterbau<'_>> {
        crate::sperren::sperren(&self.0)
            .insert(label.to_string())
            .then(|| Fensterbau {
                im_bau: self,
                label: label.to_string(),
            })
    }
}

impl Drop for Fensterbau<'_> {
    fn drop(&mut self) {
        crate::sperren::sperren(&self.im_bau.0).remove(&self.label);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gleiches_label_ist_bis_zur_freigabe_reserviert() {
        let im_bau = FensterImBau::default();
        let bau = im_bau.reservieren("einstellungen");
        assert!(bau.is_some());
        assert!(im_bau.reservieren("einstellungen").is_none());
        drop(bau);
        assert!(im_bau.reservieren("einstellungen").is_some());
    }

    #[test]
    fn verschiedene_labels_bleiben_unabhaengig() {
        let im_bau = FensterImBau::default();
        let _a = im_bau.reservieren("fenster-a").unwrap();
        assert!(im_bau.reservieren("fenster-b").is_some());
    }
}
