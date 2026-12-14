# Architektur von LexLata

Einstiegspunkte, Zuständigkeiten und maßgebliche Datenquellen.

## Einstieg und Zuständigkeiten

[Start](../src/main.tsx) wählt Desktop, Mobile oder Hilfsfenster. [App](../src/desktop/App.tsx) verbindet Desktop-Fenster, Tabs und [OverlayHost](../src/desktop/components/hauptfenster/OverlayHost.tsx). [MobileApp](../src/mobile/MobileApp.tsx) verbindet eine Hauptansicht, den Overlay-Stack und die [Zielnavigation](../src/mobile/zielnavigation/useZielnavigation.ts).

Schichten: Oberfläche (`components`), Zustand und Abläufe (`hooks`), Fachlogik und Plattform (`lib`); Hooks nutzen keine Oberflächen, `lib` weder Hooks noch Oberflächen. Domain, Darstellung und Helfer bleiben unabhängig von React, Tauri und Fachabläufen. App-Eigenes liegt in `src/desktop/` und `src/mobile/`; Gemeinsames importiert nie daraus, Apps nie voneinander ([Regeln](doku/modulstruktur.md#ort-und-importrichtung)). [Glossar](GLOSSAR.md).

- [Gemeinsame Suchlogik](../src/lib/domain/app/oeffnen/oeffnen.index.ts): Eingabe, Rangfolge und Normziele für den Normmodus der Suchansicht und Öffnen-Links.
- [Fachbereich Import](../src/lib/import/) mit Gesetzesimport, [Entwicklerlauf](doku/entwicklerlauf.md), Importindex und [Datenbank](doku/datenbank.md). Landesrecht BW lädt eine unsichtbare Browseransicht ([Rust](../src-tauri/src/landesrecht_import.rs), mobil Plugin-Crate [landesrecht-mobil](../src-tauri/landesrecht-mobil/)). [Import/Export](../src/lib/import-export/import-export.index.ts) für Dateiaustausch.
- [Markierungen](../src/lib/markierungen/): Änderungen, Speicherung, Rückgängig/Wiederholen und Hilfsfensteraktionen. `markierungs-xml` besitzt MarkierungsXML und MarkierungskonflikteXML. [Konfliktprüfung](doku/markierungskonflikte.md).
- [Gesetzestextansicht](../src/components/gesetzestextansicht/gesetzestextansicht.index.ts): Struktur, Kontext, Auswahl und virtualisierte Textdarstellung mit abbrechbarer Navigation. Sichtbare Textausgaben bündelt `src/components/textanzeige/`; Darstellungsvorgaben: `src/lib/stil/`.

## Daten und Zustandsgrenzen

GesetzesXML und Nutzerdatendateien im App-Datenordner sind fensterübergreifend maßgeblich. Das [Suchverzeichnis](doku/abgeleitete-daten.md) wird aus Gesetzesdateien abgeleitet und kann neu aufgebaut werden. Dateiverträge: [XML-Formate](doku/xml-formate.md).

- [Persistenzkern](../src/lib/persistenz/kern/kern.index.ts) bündelt Pfade, Dateizugriff und Sperren. Die [Gesetzespersistenz](../src/lib/persistenz/gesetz/gesetz.index.ts) koordiniert Schreiben und Löschen über Gesetzesspeicher, nichtamtliche Titel und Suchverzeichnis. `src/lib/persistenz/nutzerdaten/` speichert Favoriten, Lesezeichen, Gesetzeskurzbefehle und zuletzt aktive Elemente. [Datenverlustschutz](doku/schutz-vor-datenverlust.md).
- [Fensterbestand](../src/lib/gesetz-laden/gesetz-laden.index.ts): geladene Darstellungsdaten je Gesetzesreferenz, gebündelte Ladezugriffe, Titelabgleich, Behalten und Vorladen. Die Haltegrenze entlädt keine Gesetze offener Tabs.
- Desktop-Tabs halten Gesetzesreferenz, Lade-, Scroll- und Klappzustand und teilen Daten im Fensterbestand. Das gemeinsame [Verlaufsmodul](../src/hooks/verlauf/verlauf.index.ts) führt den Verlauf auf Desktop je Tab und auf Mobile für die Hauptansicht. [Verlaufsregeln](doku/verlauf.md).
- [Tab-Bereithaltung und Verlauf-Bereithaltung](../src/desktop/hooks/tabs/useTabBereithaltung.ts) halten aufgebaute Gesetzestextansichten in React `Activity`; ihr Budget ist von den Gesetzesdaten im Fensterbestand getrennt. Ansichten gelten nur für ihren Datenstand.
- [Einstellungen](../src/lib/einstellungen/einstellungen.index.ts) liegen in localStorage mit Dateibackup. [Fenstersitzungen](../src/desktop/lib/persistenz/fenster/fenster.index.ts) verwenden localStorage; geschlossene Tabs bilden einen gemeinsamen Stapel.

## Vom Öffnen zur Anzeige

1. Die Suchansicht im Normmodus berechnet Treffer aus Suchverzeichnis und Importindizes.
2. Die gemeinsame [Öffnungssteuerung](../src/hooks/oeffnungssteuerung/oeffnungssteuerung.index.ts) koordiniert Bestandszugriff, Import, Zielauflösung und Abschluss. Neuere Aufträge lösen ältere ab. Desktop wählt den Zieltab; Mobile wechselt die Hauptansicht, schließt den Overlay-Stack. [Öffnungsregeln](doku/oeffnen.md#gemeinsame-öffnungssteuerung).
3. Der Fensterbestand lädt über den Gesetzspeicher und gleicht nichtamtliche Titel ab. [Darstellung](../src/lib/darstellung/darstellung.index.ts) übersetzt GesetzesXML in Darstellungsdaten. Die Gesetzestextansicht zeigt die Daten und führt den Sprung aus.

[Startregeln](doku/app-start.md): Datenordner, Desktop-Sitzung, mobile Wiederherstellung.

## Dateiänderungen und Fensterkommunikation

Speicherwege melden Gesetzesänderungen und Löschungen global. Jeder Fensterbestand entwertet betroffene Ladezugriffe, lädt benötigte Daten erneut und benachrichtigt seine Verbraucher. Die Tabanbindung übernimmt neue Datenstände; die Gesetzverwaltung schließt Tabs gelöschter Gesetze. Das Suchverzeichnis wird gesondert abgeglichen.

[Fensterkommunikation](../src/lib/plattform/fensterkommunikation/fensterkommunikation.index.ts) trennt globale Bestandsmeldungen von gerichteten Fensteraktionen. Rust koordiniert appweit Dateisperren, Importvorgänge, Fensterübergaben, Startaufgaben, den App-Update-Zustand und die Beenden-Anfrage; die fachlichen Abläufe bleiben in TypeScript. Getypte native Aufrufe: `src/lib/plattform/tauri-befehle/`. Tabübertragungen laden das Gesetz im Zielfenster und übernehmen den Sitzungszustand.

Menüstatus und -aktionen sind fensterbezogen. Das macOS-Menü ist appweit. `src/lib/plattform/tastenkuerzel/` führt den Katalog und prüft Gesetzeskurzbefehle.

## Modulgrenzen und Prüfung

Module sind von außen nur über ihr Interface zugänglich; Laufzeitkreise sind verboten. Regeln: Skill [mod](../.agents/skills/mod/SKILL.md); Prüfungen: [Modulstruktur](doku/modulstruktur.md); Skripte: [Überblick](../scripts/ueberblick.md). `npm run pruefen` prüft Code und Doku (diese Übersicht ≤ 6.000 Zeichen).
