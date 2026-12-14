# Nutzerdaten: Favoriten, Lesezeichen, Ausgewählte Gesetze, Gesetzeskurzbefehle, Einstellungen

Diese Datei hält die XML-Verträge der Nutzerdaten fest; Übersicht: [XML-Formate](../xml-formate.md).

## Favoriten

Bau/Parse: [src/lib/persistenz/nutzerdaten/favoritenSpeicher.ts](../../../src/lib/persistenz/nutzerdaten/favoritenSpeicher.ts).
Dateiname: `favoriten/{Kurztitel}_{Normgeber}-favoriten.xml`.

Die Zuordnung `<gesetz>` trägt Normgeber und Kurztitel; das Attribut
`normgeber` ist an jeder Gesetzesreferenz Pflicht. Einträge ohne Normgeber werden nicht geladen und über den bestehenden Persistenzhinweis gemeldet.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<favoriten version="1">
    <infos>
        <gesetz normgeber="de-bund">BGB</gesetz>
        <verarbeitungszeit>2026-09-20T10:15:30Z</verarbeitungszeit>
    </infos>
    <inhalt>
        <eintrag><bezeichnung>§ 433</bezeichnung></eintrag>
        <eintrag><bezeichnung>§ 434</bezeichnung></eintrag>
    </inhalt>
</favoriten>
```

## Lesezeichen

Bau/Parse: [src/lib/persistenz/nutzerdaten/lesezeichenSpeicher.ts](../../../src/lib/persistenz/nutzerdaten/lesezeichenSpeicher.ts).
AppData-Pfad: `lesezeichen/lesezeichen.xml` (gesetzesübergreifend).
Exportdateiname: `lesezeichen.xml`. Vergleiche, Gruppierung und
Öffnen vergleichen den Normgeber exakt und den Kurztitel ohne Beachtung der
Groß-/Kleinschreibung.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<lesezeichen version="1">
    <infos>
        <verarbeitungszeit>2026-09-20T10:15:30Z</verarbeitungszeit>
    </infos>
    <inhalt>
        <eintrag>
            <bezeichnung>§ 433</bezeichnung>
            <gesetz normgeber="de-bund">BGB</gesetz>
        </eintrag>
    </inhalt>
</lesezeichen>
```

## Ausgewählte Gesetze

Bau/Parse: [src/lib/persistenz/nutzerdaten/ausgewaehlteGesetzeSpeicher.ts](../../../src/lib/persistenz/nutzerdaten/ausgewaehlteGesetzeSpeicher.ts).
AppData-Pfad: `ausgewaehlte-gesetze/ausgewaehlte-gesetze.xml`. Eigenständiger
Bestand bewusst gespeicherter Gesetzesreferenzen (Mobile), unabhängig von den
Gesetzeskurzbefehlen. Jede Gesetzesreferenz steht als `gesetz` mit
Pflicht-Normgeber direkt in `inhalt`; keine Normen, Titel, Zeitpunkte je
Eintrag oder manuelle Reihenfolge. Geschrieben wird alphabetisch nach
Kurztitel, Normgeber als Gleichstandsregel. Gleichheit: Normgeber exakt,
Kurztitel ohne Beachtung der Groß-/Kleinschreibung; doppelte Einträge werden
beim Laden einmal übernommen. Ungültige Einträge werden nach Vollsicherung
entfernt; eine leere Liste löscht die Datei.

Der mobile Datei-Import prüft die gesamte XML-Datei vor der Übernahme.
Er vergleicht die eindeutigen Gesetzesreferenzen unabhängig von Reihenfolge
und Metadaten. Bei einem abweichenden Bestand vereinigt **Zusammenführen**
die Referenzen, **Ersetzen** übernimmt den validierten Importbestand. Vor
einer solchen Änderung sichert die App den vorherigen Dateiinhalt neben
der Bestandsdatei als `ausgewaehlte-gesetze.xml.bak`. Lesen, Sichern und
Schreiben erfolgen unter der Bestandssperre. Nach erfolgreicher Übernahme
lädt die Sammlungsansicht den aktuellen Stand. Der Export gibt die
vorhandene Bestandsdatei unverändert aus.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<ausgewaehlteGesetze version="1">
    <infos>
        <verarbeitungszeit>2026-11-28T10:00:00Z</verarbeitungszeit>
    </infos>
    <inhalt>
        <gesetz normgeber="de-bund">BGB</gesetz>
        <gesetz normgeber="de-bund">GG</gesetz>
    </inhalt>
</ausgewaehlteGesetze>
```

### Speicherregel für Favoriten und Lesezeichen

Die gespeicherte Bezeichnung folgt der gemeinsamen
[Bezeichnungsregel](markierungen.md#bezeichnungen). Alle Schreibwege speichern
die volle Bezeichnung der aufgelösten Norm, auch bei loser Eingabe oder Import.
Die Seitenleisten zeigen eine verkürzte Form, etwa „433“ statt „§ 433“ oder
„229 3“ statt „Art. 229 § 3“. Diese Anzeige und die Sperre mehrdeutiger
verkürzter Formen sind Oberflächenregeln.
Gleichheit und doppelte Einträge bleiben ein Zeichenvergleich; abweichende
Schreibweisen können daher nebeneinander stehen. Erwägungsgründe werden über
ihre eigene Bezeichnung aufgelöst; fehlt der Erwägungsgrund, gibt es keinen
unscharfen Fallback.

## Gesetzeskurzbefehle

Aufbau und Lesen des Formats liegen in [gesetzeskurzbefehlDateiformat.ts](../../../src/lib/persistenz/nutzerdaten/gesetzeskurzbefehlDateiformat.ts). Der [Speicher](../../../src/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher.ts) prüft beim Import unter Dateisperre die Belegungen auf dem Zielsystem. Der Bericht weist abgelehnte Einträge aus. Sind alle Einträge unbrauchbar, bleibt die Bestandsdatei auch beim Ersetzen erhalten.
Dateiname: `einstellungen/gesetzeskurzbefehle.xml`. Der alte Pfad
`einstellungen/Kurzbefehle.xml` wird weder gelesen, verändert noch gelöscht.
Ein ausschließlich alter Bestand ergibt einen leeren neuen Bestand; XML mit
Wurzel `kurzbefehle` wird beim Import nicht als Gesetzeskurzbefehlformat erkannt.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<gesetzeskurzbefehle version="1">
    <infos>
        <verarbeitungszeit>2026-09-20T10:15:30Z</verarbeitungszeit>
    </infos>
    <inhalt>
        <gesetzeskurzbefehl>
            <gesetz normgeber="de-bund">BGB</gesetz>
            <taste primaer="true">b</taste>
        </gesetzeskurzbefehl>
    </inhalt>
</gesetzeskurzbefehle>
```

- Schreiben und Löschen erhalten eine vollständige Gesetzesreferenz. Die
  Gesetzeskurzbefehlstabelle im Code verwendet `gesetzesreferenzSchluessel()`; das Auslösen
  eines Gesetzeskurzbefehls findet das Gesetz auf dem Gerät anhand dieses
  schreibungsunabhängigen Schlüssels.
- `primaer`, `sekundaer`, `shift` und `alt` stehen nur als wahre Attribute an
  `<taste>`. Primär bedeutet auf macOS Command, auf Linux/Windows Strg;
  sekundär jeweils die andere Taste. Die Zuordnung bleibt beim Austausch
  erhalten. Bei einer Zifferntaste bleibt die Ziffer auch mit Umschalt als
  Tastenwert erhalten.

## Einstellungen-Export

Der Export entsteht in [einstellungenXML.ts](../../../src/lib/einstellungen/einstellungenXML.ts).
Die gemeinsame Prüfung und das Lesen übernimmt [einstellungenXMLLesen.ts](../../../src/lib/einstellungen/einstellungenXMLLesen.ts).
Export und automatisches Backup verwenden dasselbe flache Format (kein
`<infos>`/`<inhalt>`). Wiederherstellung und Grenzen des Backups:
[Schutz vor Datenverlust](../schutz-vor-datenverlust.md#verlust-der-webview-einstellungen).

```xml
<?xml version="1.0" encoding="UTF-8"?>
<einstellungen version="1" plattform="desktop">
    <verarbeitungszeit>2026-09-20T10:15:30Z</verarbeitungszeit>
    <farbschema>dunkel</farbschema>
</einstellungen>
```

Das Pflichtattribut `plattform` gibt die Herkunft an. Zulässig sind
`desktop` und `mobile`. Dieselbe Plattformart gilt für Handy und Tablet.
Fehlende, leere und unbekannte Angaben führen zur Ablehnung der Datei vor
der Übernahme. Das gilt auch für alte Exporte ohne Plattformangabe.

Die feste Zuordnung der XML-Tags zu Speicherschlüsseln bestimmt auch ihren
Übernahmeumfang. Der Export enthält nur explizit gesetzte Einstellungen
der eigenen Plattformart und lässt Standardwerte aus, die lediglich aus
dem fehlenden Schlüssel folgen. Bei gleicher Plattformart ersetzt die
Datei alle auf dem Ziel exportierbaren Einstellungen. Bei verschiedener
Plattformart ersetzt sie die plattformübergreifenden Werte. Fehlende Tags
entfernen den gespeicherten Wert im jeweiligen Übernahmeumfang, sodass
der Zielstandard gilt. Der Vergleich verwendet denselben Umfang und
ignoriert den Zeitstempel.

Die fünf ersetzten Optionen verwenden ausschließlich die unten genannten
Tags und `lexlata.<tag>`-Schlüssel. Die früheren Tags
`markierungenAktiviert`, `strukturLeisteSkalierung`, `gesetzestextAkzent`,
`zeilenlaengeBreite` und `tastaturHinweiseAusblenden` werden weder gelesen noch übernommen; ihre gespeicherten
Schlüssel bleiben auch bei Import und Reset unberührt. Ohne neuen Wert gelten
die bisherigen Standards. `markierungenDeaktiviert` hat den Standard `false`:
Die Checkbox „Markierungen deaktivieren“ ist nicht angehakt, Markierungen sind
sichtbar und anlegbar. `true` hakt sie an, blendet Markierungen aus und sperrt
das Anlegen; gespeicherte Markierungen bleiben erhalten.

Die Tabelle nennt die vorgesehenen Rohwerte. Der negativ benannte Name
`markierungenDeaktiviert` bedeutet bei `true` das Abschalten und Ausblenden.

Für alle Dateiwege prüft die App dieselbe XML-Struktur, Herkunft und
die in der RelaxNG-Datei festgelegten Wertebereiche. XML mit einer DTD
wird abgelehnt. Erweiterungselemente bleiben zulässig und werden ignoriert.
Gültige Werte werden als Rohtext übernommen. Für Felder, bei denen das
Schema beliebigen Text erlaubt, gelten die Regeln des Laufzeitzugriffs.
Unbekannte Farben fallen beispielsweise auf `blau`, ein unbekanntes
Aktualisierungsintervall auf `woechentlich` zurück.

Desktop-exklusiv sind `leistenSchriftgroesse`,
`seitenleistenTastenkuerzel`, `leistenTauschen`, `minimalistischerModus`,
`appUpdatesAutomatischSuchen`, `linuxTitelleistenPraeferenz` und
`plattformfremdeUiAnzeigen`. Mobile-exklusiv sind `seitenleistenGroesse`,
`seitenleisteLinks` und `tastaturModus`. `schriftgroesse` gilt auf beiden
Plattformarten, wird aber ausschließlich bei gleicher Plattformart übernommen.

Export und Backup lassen ungültige Schriftgrößen, Randbreiten und mobile Einstellungswerte aus. Die angegebenen Wertebereiche für diese Einstellungen gelten auch beim Einlesen der XML. Fehlende Werte werden beim Export nicht durch Voreinstellungen ergänzt.

| XML-Tag                             | Vorgesehener Rohwert                                                                                                                               | Bedeutung von `true`                                                    |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `verarbeitungszeit`                 | UTC-Zeitstempel der Erzeugung; kein Einstellungswert                                                                                               | Nicht boolesch                                                          |
| `farbschema`                        | `system`, `hell`, `dunkel`                                                                                                                         | Nicht boolesch                                                          |
| `appAkzentfarbe`                    | `blau`, `lila`, `pink`, `rot`, `orange`, `gelb`, `gruen`, `grau`                                                                                   | Nicht boolesch                                                          |
| `gesetzestextAkzentfarbe`           | dieselben acht Farbwerte                                                                                                                           | Nicht boolesch                                                          |
| `markierungsfarbe`                  | dieselben acht Farbwerte                                                                                                                           | Nicht boolesch                                                          |
| `schriftgroesse`                    | Ganze Zahl in CSS-px, Desktop 11–24 und Mobile 10–24                                                                                               | Nicht boolesch                                                          |
| `leistenSchriftgroesse`             | Zahl als String, ohne Wertebereichsprüfung beim Lesen                                                                                              | Nicht boolesch                                                          |
| `schriftart`                        | `sans`, `serif`                                                                                                                                    | Nicht boolesch                                                          |
| `zeilenabstand`                     | Zahl als String, ohne Wertebereichsprüfung beim Lesen                                                                                              | Nicht boolesch                                                          |
| `satzNeuZeile`                      | `true`, `false`                                                                                                                                    | Jeden Satz in neuer Zeile beginnen (sonst fortlaufend)                  |
| `blocksatz`                         | `true`, `false`                                                                                                                                    | Blocksatz verwenden                                                     |
| `silbentrennung`                    | `true`, `false`                                                                                                                                    | Silbentrennung verwenden                                                |
| `randbreite`                        | `schmal`, `normal`, `breit`                                                                                                                        | Nicht boolesch                                                          |
| `strukturKontextLeisteGroesse`      | `klein`, `normal`, `gross`                                                                                                                         | Nicht boolesch                                                          |
| `lesbareZeilenlaenge`               | `true`, `false`                                                                                                                                    | Zeilenlänge begrenzen                                                   |
| `lesbareZeilenlaengeBreite`         | `schmal`, `normal`, `breit`                                                                                                                        | Nicht boolesch                                                          |
| `uiGroesse`                         | `klein`, `normal`, `gross`                                                                                                                         | Nicht boolesch                                                          |
| `markierungenDeaktiviert`           | `true`, `false`                                                                                                                                    | Markierungen ausblenden und Anlegen sperren; Bestand erhalten           |
| `minimalistischerModus`             | `true`, `false`                                                                                                                                    | Minimalistischen Modus verwenden                                        |
| `euFassung`                         | `konsolidiert-mit-erwaegungsgruenden` (Standard), `konsolidiert`, `original`; betrifft Erstimport und Aktualisierung                               | Nicht boolesch                                                          |
| `euDurchfuehrungsaktSuche`          | `true`, `false` (Standard); blendet unscharfe Durchführungsakte-Angebote ein                                                                       | Unscharfe Angebote von Durchführungsakten anzeigen                      |
| `nachbereitungBeiImport`            | `aus`, `verweise`, `saetze`, `saetze-und-verweise`                                                                                                 | Nicht boolesch                                                          |
| `seitenleistenTastenkuerzel`        | `true`, `false`                                                                                                                                    | Anzeige und Kürzel in den Seitenleisten aktivieren (Standard `false`)   |
| `datenbankVerwenden`                | `true` (Standard), `false`; Schema prüft den Wert                                                                                                  | LexLata-Datenbank verwenden; `false` schließt jede Datenbanknutzung aus |
| `datenbankAktualisierungsintervall` | `nie`, `stuendlich`, `sechsstuendlich` (Standard), `taeglich`, `woechentlich`; Schema prüft den Wert; bleibt bei abgeschalteter Datenbank erhalten | Nicht boolesch                                                          |
| `direktAktualisierungsintervall`    | `taeglich`, `woechentlich` (Standard), `zweiwoechentlich`, `nie`; Intervall der automatischen Aktualisierung aus Originalquellen                   | Nicht boolesch                                                          |
| `linuxTitelleistenPraeferenz`       | `nativ`, `eigene`; leer oder ungültig bedeutet keine Entscheidung                                                                                  | Nicht boolesch                                                          |
| `plattformfremdeUiAnzeigen`         | `true`, `false`                                                                                                                                    | Plattformfremde Oberflächenelemente anzeigen                            |
| `zitatAbkuerzungenAktiv`            | `true`, `false`                                                                                                                                    | Abkürzungen beim Zitieren verwenden                                     |
| `zitatOhnePunkt`                    | `true`, `false`                                                                                                                                    | Schlusspunkt im Zitat weglassen                                         |
| `zitatRoemischeAbsaetze`            | `true`, `false`                                                                                                                                    | Absätze im Zitat römisch schreiben                                      |
| `leistenTauschen`                   | `true`, `false`                                                                                                                                    | Seitenleisten tauschen                                                  |
| `appUpdatesAutomatischSuchen`       | `true` (Standard, auch bei fehlendem Element), `false`                                                                                             | Automatisch nach Updates suchen                                         |
| `seitenleistenGroesse`              | `36`, `44`, `56` als Wunschgröße in CSS-px, Standard `44`                                                                                          | Nicht boolesch                                                          |
| `seitenleisteLinks`                 | `true`, `false`                                                                                                                                    | Seitenleiste links anzeigen                                             |
| `tastaturModus`                     | `system`, `normeingaben`, `lexlata`                                                                                                                | Nicht boolesch                                                          |

Bei der Linux-Titelleistenpräferenz ist der frühere Wert `custom` ungültig und führt wie ein fehlender Wert zur Erstabfrage. Export und Import erhalten rohe Textwerte unverändert; auch nach einem solchen Austausch wird daraus keine Wahl der eigenen Titelleiste. Das Schema lässt weiterhin rohe Textwerte zu.

Die Zuordnung steht in [einstellungenZuordnung.ts](../../../src/lib/einstellungen/einstellungenZuordnung.ts). Laufzeitzugriffe stehen in
[src/hooks/einstellungen/](../../../src/hooks/einstellungen), Auswahltypen in [gesetzTextDarstellung.ts](../../../src/lib/stil/gesetzTextDarstellung.ts) und
[farbpalette.ts](../../../src/lib/einstellungen/farbpalette.ts).
