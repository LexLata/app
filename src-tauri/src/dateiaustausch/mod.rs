// Native Dateiauswahl und Exportübergabe. Die WebView erhält keine Pfade oder URIs.
mod austauschdateien;
pub(crate) mod dateiaustausch_befehle;
mod plattform;
#[cfg(target_os = "android")]
pub(crate) use plattform::einrichten;
