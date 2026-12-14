# Entwicklerlauf

Diese Anleitung beschreibt die Befehle zum Beschaffen, Erzeugen, Zusammenstellen und Auswerten von Gesetzen.

## Befehle

```sh
npm run gesetze -- AKTION AUSWAHL [OPTIONEN]
```

| Aktion              | Aufgabe                                          | Auswahl `alle`                                                  |
| ------------------- | ------------------------------------------------ | --------------------------------------------------------------- |
| `quelldateien`      | Quelldateien herunterladen                       | Mitgelieferte Bund-/BW-Importindizes und kuratierte Europaliste |
| `gesetzesxml`       | GesetzesXML aus lokalen Quelldateien erzeugen    | Vorhandene Quelldateien                                         |
| `kopieren`          | GesetzesXML für den Datei-Import zusammenstellen | Vorhandenes GesetzesXML                                         |
| `verweisdiagnose`   | Getaggte Verweise untersuchen                    | Vorhandenes GesetzesXML                                         |
| `praefixstrukturen` | PräfixstrukturXML aus GesetzesXML aktualisieren  | Vorhandenes GesetzesXML (Bund/BW)                               |
| `praefixdiagnose`   | Unklare Präfixstrukturen untersuchen             | Gespeicherte `unklar`-Befunde (Bund/BW)                         |

Nur `quelldateien` greift zum Abruf von Gesetzen auf das Netz zu. Es verändert kein GesetzesXML. Die übrigen Aktionen arbeiten ausschließlich mit lokalen Dateien; Diagnosen ändern keine Eingabedateien.

### Auswahl

| Auswahl                  | Bedeutung                                                               |
| ------------------------ | ----------------------------------------------------------------------- |
| `alle`                   | Gesamter für die Aktion maßgeblicher Bestand (siehe oben)               |
| `de-bund`, `de-bw`, `eu` | Derselbe Bestand, beschränkt auf einen Normgeber                        |
| `de-bund:BGB eu:DSGVO`   | Ausdrücklich benannte Gesetze (beliebig viele)                          |
| `grundbestand`           | [Liste der wichtigsten Gesetze](testdaten/grundbestand.xml)             |
| `--liste PFAD`           | Eigene Liste im [Grundbestandsformat](xml-formate/indizes-und-titel.md) |

Kurztitel mit Leerzeichen in Anführungszeichen setzen, z. B. `'de-bund:SGB 8'`. Groß-/Kleinschreibung des Kurztitels ist unerheblich. Alle Aktionen sind auf die drei genannten Normgeber beschränkt. Bei ausdrücklich gewählten Gesetzen oder Listen werden fehlende Eingaben gemeldet; unbekannte oder mehrdeutige Referenzen werden nicht stillschweigend übergangen. Die beiden Präfixaktionen lassen EU-Rechtsakte aus gemischten Listen aus und melden dies; eine ausschließlich ausdrücklich gewählte EU-Auswahl ist unzulässig.

### Optionen

| Option                 | Wirkung                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| `--neu`                | Ausgewählte Ergebnisse archivieren und neu erzeugen (Quelldateien, GesetzesXML, Präfixstrukturen) |
| `--anzahl N`           | Höchstens N tatsächlich zu bearbeitende Gesetze (nur dieselben drei Aktionen ohne `--neu`)        |
| `--vorschau`           | Geplante Arbeit anzeigen; keine Schreibvorgänge, Downloads oder Appstarts                         |
| `--debug`              | Ausführliche Meldungen                                                                            |
| `--ziel PFAD`          | Anderer Ausgabeordner (nur `kopieren`)                                                            |
| `--importindizes PFAD` | Abweichende Bund-/BW-Importindizes für `verweisdiagnose`, unter `arbeitsdaten/`                   |
| `--hilfe`              | Aufruf und zulässige Optionen anzeigen                                                            |

Ohne `--neu` werden bei den drei erzeugenden Aktionen nur Lücken geschlossen. Kopieren erstellt einen aktuellen Abzug, Diagnosen untersuchen jedes Mal neu. `--anzahl` und `--neu` sind nicht kombinierbar.

## Beispiele

**Grundbestand erstmals beschaffen und für den Datei-Import zusammenstellen:**

```sh
npm run gesetze -- quelldateien grundbestand &&
npm run gesetze -- gesetzesxml grundbestand &&
npm run gesetze -- kopieren grundbestand
```

In der App anschließend „Dateien importieren“ wählen und die Dateien aus `arbeitsdaten/grundbestand/` auswählen.

**Verweistagging nach einer Änderung untersuchen (ohne Downloads):**

```sh
npm run gesetze -- gesetzesxml grundbestand --neu &&
npm run gesetze -- verweisdiagnose grundbestand
```

**Abgebrochenen Konvertierungslauf fortsetzen (ohne erneute Archivierung):**

```sh
npm run gesetze -- gesetzesxml grundbestand
```

Weitere Beispiele:

```sh
npm run gesetze -- quelldateien de-bund --neu
npm run gesetze -- gesetzesxml de-bund:BGB de-bund:GG --neu
npm run gesetze -- gesetzesxml de-bw --anzahl 10
npm run gesetze -- gesetzesxml grundbestand --neu --vorschau
npm run gesetze -- kopieren grundbestand --ziel arbeitsdaten/testgesetze
npm run gesetze -- praefixstrukturen de-bund --neu
npm run gesetze -- praefixdiagnose alle
npm run gesetze -- --hilfe
```

`&&` startet den nächsten Befehl nur nach erfolgreichem Abschluss des vorherigen.

## Neuerzeugung und Wiederaufnahme

`--neu` archiviert zunächst alle bisherigen Ergebnisse der Auswahl unter `arbeitsdaten/archiv/<laufkennung>/`, mit gespiegelter Verzeichnisstruktur. Erst danach beginnt die Neuerzeugung. Bei PräfixstrukturXML wird die bisherige Liste gesichert und nur die ausgewählten Einträge werden entfernt. Andere Gesetze und Verarbeitungsstufen bleiben unverändert. Archive werden nicht automatisch gelöscht.

- Abbruch während der Neuerzeugung: denselben Befehl ohne `--neu` wiederholen (nach vollständig abgeschlossener Archivierung). Fertige Dateien bzw. Befunde bleiben erhalten.
- Abbruch während der Archivierung: denselben Befehl mit `--neu` wiederholen, um die begonnene Archivierung abzuschließen. Der Lauf weist darauf hin. Die aktuelle Auswahl wird erneut eingelesen; zunächst werden die begonnenen Archivschritte abgeschlossen. Dabei können inzwischen abgewählte Ergebnisse im Archiv bleiben. Neu hinzugekommene ausgewählte Ergebnisse werden anschließend gegebenenfalls zusätzlich archiviert.

EU-Quellen bestehen aus Formex-Archiven und Herkunftsangabe. Diese werden zusammen archiviert; die Herkunftsangabe wird zuletzt gespeichert. Verwendet wird die konsolidierte Fassung mit Erwägungsgründen aus dem Originaltext, ersatzweise der Originaltext. Fehlt eine notwendige Ergänzung, wird der Teilerfolg gemeldet; mit `quelldateien … --neu` lässt er sich erneut versuchen.

## Dateien und Berichte

| Inhalt               | Ablage                                                                            |
| -------------------- | --------------------------------------------------------------------------------- |
| Bund/BW-Quelldateien | `arbeitsdaten/quelldateien/<normgeber>/` (`.xml`/`.html`)                         |
| EU-Quelldateien      | `arbeitsdaten/quelldateien/eu/{konsolidiert,original,herkunft}/` (`.zip`/`.json`) |
| GesetzesXML          | `arbeitsdaten/gesetzesxml/<normgeber>/<kurztitel>.xml`                            |
| Kopien               | `arbeitsdaten/grundbestand/<kurztitel>_<normgeber>.xml`                           |
| PräfixstrukturXML    | `docs/daten/praefixstrukturen/<normgeber>.xml`                                    |
| Archive und Berichte | `arbeitsdaten/archiv/`, `arbeitsdaten/berichte/`                                  |

`arbeitsdaten/` ist gitignoriert; Sonderzeichen in Dateinamen sind kodiert. `kopieren` aktualisiert die Kopien und entfernt nicht mehr ausgewählte Kopien aus dem dedizierten Zielordner, nicht die ursprünglichen Dateien. Ein eigener Zielordner muss ausschließlich diesem Zweck dienen; fremde Dateien und Verknüpfungen werden nicht überschrieben.

Die Verweisdiagnose bezieht auch Verweisziele außerhalb der Auswahl ein, soweit ihr GesetzesXML vorliegt. Berichte unter `arbeitsdaten/berichte/diagnose/`: `verweisdiagnose.gruppen.json` und `verweisdiagnose.fundstellen.json` (mit Eingabestand, Hashwerten und nullbasierten UTF-16-Textpositionen, Ende exklusiv). Befunde sind Hinweise, keine nachgewiesenen Fehler. `--importindizes` erwartet `de-bund.xml` und `de-bw.xml` im angegebenen Ordner.

Die PräfixstrukturXML enthält auch Leerbefunde; diese zählen als vorhandene Ergebnisse. Fehlgeschlagene Ermittlungen werden nicht gespeichert und beim nächsten Lauf erneut versucht. Die Präfixdiagnose untersucht nur `unklar`-Befunde und schreibt `belege.json`, `faelle.csv` und `zusammenfassung.md`. Die App nutzt PräfixstrukturXML nicht ([Format](xml-formate/indizes-und-titel.md#präfixstrukturxml)).

## Ausführung und Fehler

Im Projektverzeichnis ausführen, nicht mehrere Entwicklerläufe gleichzeitig. Für Beschaffung, Konvertierung und Präfixstrukturen die normale Entwicklungs-App schließen (Port 1420); der Lauf startet die Entwicklungs-App ohne Hauptoberfläche und beendet sie selbst. Kopieren, Diagnosen und Vorschau benötigen keinen Appstart. Installierte Gesetze bleiben unverändert; AppData-Importindizes können beim Abgleich aktualisiert werden.

Der Lauf meldet Erfolge, Auslassungen, Teilerfolge und Fehler. Einzelne Gesetzfehler hindern die weitere Bearbeitung nicht; Infrastruktur- und Dateifehler können abbrechen. Ein unvollständig erfüllter Auftrag liefert Fehlercode 1; Berichte werden soweit möglich trotzdem geschrieben. Bei Strg+C kann der Abschlussbericht fehlen, vollständig gespeicherte Ergebnisse bleiben erhalten.

Der [Entwicklerlauf](../../src/lib/import/entwicklerlauf/entwicklerlauf.index.ts) ist nur im Entwicklungsbau enthalten ([App-Einstieg](../../src/main.tsx), [native Befehle](../../src-tauri/src/commands/entwicklerlauf.rs)).

Die Nachbereitung verwendet dieselben Referenzgrundlagen wie die App ([Verweistagging](datenbank.md#3-gemeinsame-codebasis)): Bund- und BW-Importindizes aus AppData sowie die mitgelieferten EU-Referenzen und Verweisaliase. Sie ist nicht auf die aktuelle Auswahl beschränkt. Die App übermittelt bestätigte Ergebnisse strukturiert an den aufrufenden Prozess; bei fehlender oder ungültiger Abschlussantwort gilt der Lauf als unvollständig.
