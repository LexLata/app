// Die Paketidentität entscheidet nur über die Updatezuständigkeit.
#[cfg(any(not(windows), test))]
use tauri::utils::config::BundleType;

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AppUpdateZustaendigkeit {
    Selbstupdate,
    LinuxPaketinstallation,
    WindowsPaketverwaltung,
    #[cfg(any(windows, test))]
    WindowsPaketkontextUnbekannt,
}

impl AppUpdateZustaendigkeit {
    pub(super) fn suchen_erlaubt(self) -> bool {
        self == Self::Selbstupdate || self == Self::LinuxPaketinstallation
    }
}

#[cfg(any(windows, test))]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum WindowsPaketkontext {
    Paketiert,
    NichtPaketiert,
    Unbekannt,
}

#[cfg(any(windows, test))]
fn paketkontext_aus_rueckgabe(
    status: u32,
    unzureichender_puffer: u32,
    kein_paket: u32,
) -> WindowsPaketkontext {
    match status {
        status if status == unzureichender_puffer => WindowsPaketkontext::Paketiert,
        status if status == kein_paket => WindowsPaketkontext::NichtPaketiert,
        _ => WindowsPaketkontext::Unbekannt,
    }
}

#[cfg(any(windows, test))]
fn windows_zustaendigkeit(paketkontext: WindowsPaketkontext) -> AppUpdateZustaendigkeit {
    match paketkontext {
        WindowsPaketkontext::Paketiert => AppUpdateZustaendigkeit::WindowsPaketverwaltung,
        WindowsPaketkontext::NichtPaketiert => AppUpdateZustaendigkeit::Selbstupdate,
        WindowsPaketkontext::Unbekannt => AppUpdateZustaendigkeit::WindowsPaketkontextUnbekannt,
    }
}

#[cfg(windows)]
pub(super) fn beim_start_ermitteln() -> AppUpdateZustaendigkeit {
    use windows::Win32::Foundation::{APPMODEL_ERROR_NO_PACKAGE, ERROR_INSUFFICIENT_BUFFER};
    use windows::Win32::Storage::Packaging::Appx::GetCurrentPackageFullName;

    let mut laenge = 0;
    // SAFETY: `laenge` ist ein gültiger, beschreibbarer u32-Wert.
    // Bei einer Pufferlänge von 0 erlaubt die Windows-API einen
    // Nullzeiger als Namenspuffer zur reinen Größenabfrage.
    let status = unsafe { GetCurrentPackageFullName(&mut laenge, None) };
    let paketkontext = paketkontext_aus_rueckgabe(
        status.0,
        ERROR_INSUFFICIENT_BUFFER.0,
        APPMODEL_ERROR_NO_PACKAGE.0,
    );
    if paketkontext == WindowsPaketkontext::Unbekannt {
        eprintln!(
            "App-Update: Windows-Paketkontext unbekannt (GetCurrentPackageFullName: {}).",
            status.0
        );
    }
    windows_zustaendigkeit(paketkontext)
}

#[cfg(any(not(windows), test))]
fn ohne_windows(installationsart: Option<BundleType>) -> AppUpdateZustaendigkeit {
    if matches!(installationsart, Some(BundleType::Deb | BundleType::Rpm)) {
        AppUpdateZustaendigkeit::LinuxPaketinstallation
    } else {
        AppUpdateZustaendigkeit::Selbstupdate
    }
}

#[cfg(not(windows))]
pub(super) fn beim_start_ermitteln() -> AppUpdateZustaendigkeit {
    ohne_windows(tauri::utils::platform::bundle_type())
}

#[cfg(test)]
mod tests {
    use super::*;
    use AppUpdateZustaendigkeit::*;

    #[test]
    fn windows_api_rueckgaben_bestimmen_updatezustaendigkeit() {
        for (status, erwartet) in [
            (122, WindowsPaketverwaltung),
            (15700, Selbstupdate),
            (0, WindowsPaketkontextUnbekannt),
            (5, WindowsPaketkontextUnbekannt),
        ] {
            assert_eq!(
                windows_zustaendigkeit(paketkontext_aus_rueckgabe(status, 122, 15700)),
                erwartet
            );
        }
    }

    #[test]
    fn nur_deb_und_rpm_verweisen_auf_die_release_seite() {
        for art in [BundleType::Deb, BundleType::Rpm] {
            assert_eq!(ohne_windows(Some(art)), LinuxPaketinstallation);
        }
        for art in [BundleType::AppImage, BundleType::App, BundleType::Dmg] {
            assert_eq!(ohne_windows(Some(art)), Selbstupdate);
        }
        assert_eq!(ohne_windows(None), Selbstupdate);
    }
}
