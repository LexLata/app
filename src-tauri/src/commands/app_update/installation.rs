// Installiert erst nach Zustimmung aller Fenster und schützt vor parallelen Aufrufen.
use super::{
    AppUpdate, AppUpdateFehler, AppUpdateMeldung, AppUpdateQuelle, AppUpdateZustaendigkeit,
    AppUpdateZustand, Installationsergebnis, Stand,
};
use crate::fenster::beenden_anfrage::{
    BeendenAnfrage, BeendenErgebnis, BeendenFenster, BeendenFrist,
};
use std::sync::{Arc, Mutex};

struct Installationswache<'a, F, P> {
    stand: &'a Mutex<Stand<F, P>>,
}

impl<F, P> Drop for Installationswache<'_, F, P> {
    fn drop(&mut self) {
        crate::sperren::sperren(self.stand).installation_laeuft = false;
    }
}

impl<F: Clone, P> AppUpdate<F, P> {
    /// Nur aus `bereit`: erst die Beenden-Anfrage, dann Installation und Neustart.
    pub(super) async fn installieren<Q: AppUpdateQuelle<Fund = F, Paket = P>>(
        &self,
        quelle: &Q,
        anfrage: &BeendenAnfrage,
        fenster: &impl BeendenFenster,
        frist: &impl BeendenFrist,
        melden: impl Fn(&AppUpdateMeldung),
    ) -> Result<Installationsergebnis, String> {
        if self.zustaendigkeit != AppUpdateZustaendigkeit::Selbstupdate {
            return Err("Diese Installation erlaubt keine eigenen App-Updates.".into());
        }
        let _wache = {
            let mut stand = crate::sperren::sperren(&self.stand);
            if stand.installation_laeuft {
                return Ok(Installationsergebnis::BeendenLaeuftBereits);
            }
            let bereit = matches!(stand.zustand, AppUpdateZustand::Bereit { .. })
                && stand.paket.is_some()
                && stand.fund.is_some();
            if !bereit {
                return Err("Kein installationsbereites App-Update.".into());
            }
            stand.installation_laeuft = true;
            Installationswache { stand: &self.stand }
        };
        let vorbereitet = match anfrage.anfragen(fenster, frist).await {
            BeendenErgebnis::AlleBereit(vorbereitet) => vorbereitet,
            BeendenErgebnis::Abbruch => return Ok(Installationsergebnis::Abbruch),
            BeendenErgebnis::LaeuftBereits => {
                return Ok(Installationsergebnis::BeendenLaeuftBereits)
            }
        };

        let (version, fund, paket) = {
            let stand = crate::sperren::sperren(&self.stand);
            match (&stand.zustand, &stand.fund, &stand.paket) {
                (AppUpdateZustand::Bereit { version, .. }, Some(fund), Some(paket)) => {
                    (version.clone(), fund.clone(), Arc::clone(paket))
                }
                _ => return Err("Kein installationsbereites App-Update.".into()),
            }
        };

        // In der App kehrt die Installation nur im Fehlerfall zurück.
        let ergebnis = quelle.installieren(&fund, &paket);
        crate::sperren::sperren(&self.stand).paket = None;
        match ergebnis {
            Ok(()) => vorbereitet.abschliessen(),
            Err(AppUpdateFehler { grund, detail }) => {
                eprintln!("App-Update: Installation fehlgeschlagen: {detail}");
                self.setzen(
                    AppUpdateZustand::Fehler {
                        version: Some(version),
                        grund,
                        detail,
                        ausgeblendet: false,
                    },
                    &melden,
                );
            }
        }
        Ok(Installationsergebnis::InstallationAufgerufen)
    }
}
