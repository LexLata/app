# Quelldateien, GesetzesXML und Präfixstrukturen erzeugen

Diese Anleitung beschreibt die Befehle, ihre Dateien und den Umgang mit der PräfixstrukturXML.

## Befehl wählen

| Befehl                                             | Was passiert?                                                                                             | Normgeber                    | Netz                 |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------- | -------------------- |
| `npm run quelldateien -- NORMGEBER ANZAHL`         | Fehlende Quelldateien laden und daraus GesetzesXML erzeugen.                                              | `de-bund`, `de-bw`, `eu`     | Für fehlende Quellen |
| `npm run gesetzesxml -- NORMGEBER ANZAHL`          | Fehlendes GesetzesXML aus vorhandenen Quelldateien erzeugen.                                              | `de-bund`, `de-bw`, `eu`     | Nein                 |
| `npm run praefixstrukturen -- NORMGEBER ANZAHL`    | Quellen wiederverwenden oder laden, GesetzesXML neu erzeugen und fehlende Präfixstrukturbefunde ergänzen. | `de-bund`, `de-bw`           | Für fehlende Quellen |
| `npm run praefixstrukturen -- NORMGEBER --offline` | Vorhandenes GesetzesXML neu auswerten und Präfixstrukturbefunde ersetzen.                                 | `de-bund`, `de-bw`           | Nein                 |
| `npm run praefixdiagnose`                          | Gespeichertes GesetzesXML anhand der Präfixlisten untersuchen und Diagnoseberichte schreiben.             | `de-bund`, `de-bw`           | Nein                 |
| `npm run verweisdiagnose -- --grundbestand`        | Gespeicherte Verweise prüfen und Diagnoseberichte schreiben.                                              | Alle gespeicherten Normgeber | Nein                 |
| `npm run grundbestand -- PFAD`                     | Gesetze einer Grundbestandsliste beschaffen, erzeugen und importierbar in einem Ordner sammeln.           | `de-bund`, `de-bw`, `eu`     | Für fehlende Quellen |

Der Entwicklerlauf ist ein Lauf der Entwicklungs-App, der für `quelldateien`, `gesetzesxml` und `praefixstrukturen` Gesetze beschafft, umwandelt und auswertet; die Betriebsart `praefixstrukturen` heißt Präfixlauf. Er ist nur im Entwicklungsbau enthalten, nicht im ausgelieferten Programm ([Entwicklerlauf nur im Entwicklungsbau](#entwicklerlauf-nur-im-entwicklungsbau)).

`quelldateien` und `gesetzesxml` verändern die PräfixstrukturXML nicht. Für EU gibt es keine Präfixauswertung. EU-Quelldateien werden unabhängig von den App-Einstellungen in konsolidierter Fassung mit Erwägungsgründen aus dem Originaltext beschafft; fehlt eine konsolidierte Fassung, wird der Originaltext verwendet.

## Auswahl und Wiederholung

- `NORMGEBER` und `ANZAHL` sind Platzhalter. Die Anzahl begrenzt erfolgreiche Ergebnisse. Bei `quelldateien` und `gesetzesxml` ist auch `alle` möglich; `--offline` erlaubt keine Anzahl.
- `--kurztitel GG,EGBGB` wählt statt einer Anzahl einzelne Gesetze aus; Groß-/Kleinschreibung ist gleichgültig. Bei `quelldateien` werden nur benannte Gesetze ohne vorhandene Quelle geladen; `--neu` erzwingt den Neuabruf. Bei `gesetzesxml` erzwingt die Auswahl die Neuerzeugung. Mit `--offline` beschränkt es die neue Auswertung.
- `gesetzesxml` überspringt vorhandenes GesetzesXML; `--neu` erzeugt es aus vorhandenen Quellen neu. Fehlende Quellen werden gemeldet und nicht geladen.
- Der normale Präfixlauf überspringt gespeicherte Struktur-, Leer- und Fehlerbefunde. `gescheitert ANZAHL` versucht höchstens diese Anzahl gespeicherter Fehlschläge erneut und lädt auch vorhandene Quellen neu.
- Die Offline-Auswertung ersetzt auch Leer- und Fehlerbefunde und ergänzt fehlende Listeneinträge. Einträge ohne GesetzesXML oder mit nicht auswertbarer Datei bleiben unverändert; Auslassungen stehen im Bericht.

```sh
npm run quelldateien -- de-bund 10
npm run quelldateien -- eu --kurztitel DSGVO
npm run gesetzesxml -- de-bw alle --neu
npm run praefixstrukturen -- de-bund --kurztitel GG,EGBGB
npm run praefixstrukturen -- de-bw gescheitert 10
npm run praefixstrukturen -- de-bund --offline
```

Nach Änderungen an Konvertierung oder Nachbereitung zuerst `gesetzesxml -- NORMGEBER alle --neu` ausführen, danach für Bund und BW `praefixstrukturen -- NORMGEBER --offline`.

## Dateien und Terminalausgabe

Die Arbeitsdateien liegen im Repository unter `arbeitsdaten/` und sind gitignoriert. Sonderzeichen in Kurztitel-Dateinamen sind kodiert.

| Datei                                                            | Ablage unter `arbeitsdaten/`                                                               |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Bund-Quelldatei, entpacktes XML                                  | `quelldateien/de-bund/<kurztitel>.xml`                                                     |
| BW-Quelldatei, unverändertes Gesamtausgabe-HTML                  | `quelldateien/de-bw/<kurztitel>.html`                                                      |
| EU-Quelldateien, unveränderte Formex-Archive                     | `quelldateien/eu/konsolidiert/<kurztitel>.zip`, `quelldateien/eu/original/<kurztitel>.zip` |
| EU-Herkunftsangabe zur Zuordnung und Vollständigkeit der Quellen | `quelldateien/eu/herkunft/<kurztitel>.json`                                                |
| Nachbereitetes GesetzesXML                                       | `gesetzesxml/<normgeber>/<kurztitel>.xml`                                                  |
| Fehler- und Diagnoseberichte                                     | `berichte/`                                                                                |

EU-Archive benötigen die zugehörige Herkunftsangabe für die Offline-Erzeugung. Fehlt die notwendige Originalergänzung, können Quelle und GesetzesXML als Teilerfolg vorliegen; zum erneuten Abruf `--kurztitel … --neu` verwenden.

`quelldateien`, `gesetzesxml` und `praefixstrukturen` zeigen im Terminal kompakt Status und Ergebnisse. Ausführliche Meldungen schaltet `--debug` zu, zum Beispiel:

```sh
npm run quelldateien -- de-bund 10 --debug
```

Abgeschlossene Läufe schreiben Fehlerberichte mit Erfolgen, Teilerfolgen, Fehlschlägen und Auslassungen. Bei Abbruch mit Strg+C kann der Bericht fehlen; bereits bestätigte Schreibungen bleiben erhalten.

Die normale Entwicklungs-App vorher schließen (Port 1420). Die Beschaffungs- und Präfixläufe starten im Entwicklungs-Build ohne Hauptoberfläche und beenden sich selbst. Installierte Gesetze bleiben unverändert; der Importindexabgleich kann AppData-Indizes aktualisieren. `praefixdiagnose` benötigt keinen Appstart.

Gesetzfehler erlauben die Fortsetzung; Infrastruktur- und Dateifehler brechen den Lauf ab. Scheitert ein Abruf, bleiben bisherige Dateien erhalten. Scheitert die Verarbeitung, kann bisheriges GesetzesXML gelöscht werden; die Quelldatei bleibt für einen erneuten Versuch erhalten. Löschungen werden im Bericht genannt.

## Grundbestand erzeugen

```sh
npm run grundbestand -- docs/doku/testdaten/wichtigste-gesetze.xml
npm run grundbestand -- PFAD --neu --debug
```

- `PFAD` ist eine Liste im Format [grundbestand](xml-formate/indizes-und-titel.md), absolut oder relativ zum aktuellen Verzeichnis. Vor dem Appstart wird sie gelesen und mit Importindex (`de-bund`, `de-bw`) bzw. kuratierter Europaliste (`eu`) abgeglichen; fehlt die Datei, ist sie ungültig oder enthält sie unbekannte oder mehrdeutige Kurztitel, bricht der Aufruf mit Meldung ab.
- Danach startet das Skript für `de-bund`, `de-bw` und `eu` nacheinander den Lauf `quelldateien -- NORMGEBER --kurztitel …` mit den Kurztiteln der Liste in der Schreibweise des Importindex (ein Appstart je Normgeber; Normgeber ohne Einträge entfallen). `--neu` und `--debug` gehen an jeden Lauf; ohne `--neu` werden vorhandene Quellen nicht neu geladen.
- Anschließend leert das Skript `arbeitsdaten/grundbestand/` (Verknüpfungen darin werden entfernt, ihr Ziel bleibt unberührt; ist der Ordner selbst eine Verknüpfung, bricht es ab) und kopiert je Kurztitel `arbeitsdaten/gesetzesxml/<normgeber>/<Dateiname>.xml` nach `arbeitsdaten/grundbestand/<Dateiname>_<normgeber>.xml`. Den Dateinamen übernimmt es aus dem vorhandenen Bestand (Groß-/Kleinschreibung gleichgültig), z. B. `PassG%2FPAuswG_de-bw.xml`.
- Jeder Lauf berichtet wie bisher. Gesetze, die der Bericht des Laufs unter `arbeitsdaten/berichte/` als fehlgeschlagen nennt, kopiert das Skript nicht, auch wenn noch ein älteres GesetzesXML vorliegt (etwa bei `--neu` nach gescheitertem Abruf).
- Am Ende nennt das Skript je Normgeber die Zahl der kopierten, gescheiterten und ohne Datei gebliebenen Gesetze, einzeln deren Kurztitel und einen Hinweis zum erneuten Abruf (`npm run quelldateien -- NORMGEBER --kurztitel … --neu`, bei vorhandener Quelldatei `npm run gesetzesxml -- NORMGEBER --kurztitel …`). Einzelne Gesetzfehler beenden den Ablauf nicht; eine ungültige Liste, ein Lauf mit Fehlercode (Infrastrukturfehler) oder ein Lauf ohne Bericht beendet ihn mit Fehlercode.
- Import in die App: „Dateien importieren“ wählen und alle Dateien aus `arbeitsdaten/grundbestand/` auswählen.

## Gespeicherte Verweise diagnostizieren

Für den Grundbestand bei Bedarf erst fehlende Quellen beschaffen. Anschließend erzeugt der Entwicklerlauf aus den vorhandenen Quellen GesetzesXML mit dem aktuellen Verweistagging. Die drei `gesetzesxml`-Aufrufe erfassen alle vorhandenen Quellen des jeweiligen Normgebers. Mit `--kurztitel` lässt sich die Neuerzeugung auf einzelne Gesetze beschränken.

```bash
npm run grundbestand -- docs/doku/testdaten/wichtigste-gesetze.xml
npm run gesetzesxml -- de-bund alle --neu
npm run gesetzesxml -- de-bw alle --neu
npm run gesetzesxml -- eu alle --neu
npm run verweisdiagnose -- --grundbestand
```

Die Diagnose liest unter `arbeitsdaten/gesetzesxml/<normgeber>/`. Sie benötigt weder einen Appstart noch das Netz. Für die Zielprüfung liest sie auch lokal gespeicherte Gesetze außerhalb der Ausgangsauswahl. Ein fehlendes, unlesbares oder mehrdeutig gespeichertes Zielgesetz schränkt die Prüfung ein.

```bash
npm run verweisdiagnose -- --grundbestand PFAD/ZUR/LISTE.xml
npm run verweisdiagnose -- --alle
npm run verweisdiagnose -- de-bund:BGB 'de-bund:SGB 8' eu:DSGVO
npm run verweisdiagnose -- --importindizes arbeitsdaten/indexstand --grundbestand
```

Der Bezeichnungsabgleich nutzt standardmäßig die mitgelieferten Bund- und BW-Importindizes. Wenn der Entwicklerlauf andere Indexstände verwendet hat, deren exportierte Dateien als `de-bund.xml` und `de-bw.xml` in einem eigenen Ordner unter `arbeitsdaten/` ablegen und diesen Ordner mit `--importindizes` angeben. Für Europa verwendet die Diagnose wie der Entwicklerlauf die kuratierte Europaliste und die mitgelieferte EMRK. Der Bericht weist die verwendeten Referenzdateien einschließlich der Verweisaliase mit SHA-256 aus.

Unter `arbeitsdaten/berichte/diagnose/` entsteht je Lauf ein Ordner mit zwei Dateien. `verweisdiagnose.gruppen.json` enthält Abdeckung, Dateifehler, Anzahlen und bis zu drei Beispiele je Gruppe. `verweisdiagnose.fundstellen.json` enthält alle Fundstellen mit Gruppen-ID, Gesetzesreferenz, XML-ID, Textpfad, Textposition und gespeicherten Zielen, soweit vorhanden. Dort steht auch die vollständige Liste der ausgewählten und gelesenen Dateien mit ihren Hashes. Beide Dateien tragen denselben SHA-256-Wert des Eingabestands. Die nullbasierten UTF-16-Positionen beziehen sich auf den vom Darstellungsparser gelesenen Text, das Ende ist exklusiv. Ein zusammengehöriges Vorkommen zählt einmal je Befundart. Die Zielverteilung zählt die einzelnen gespeicherten Verweise innerhalb der jeweiligen Befunde.

Die Befunde sind Hinweise für eine fachliche Prüfung. Die großzügige Suche nach möglichen ungetaggten Normangaben ordnet keine Ziele zu. Die Diagnose übernimmt die Verweise, die der Darstellungsparser aus dem XML liest. Der Original-Anschlusstext gibt den dekodierten Anschlusstext des jeweiligen Textblatts wieder. Dateifehler und nicht prüfbare Zielgesetze stehen gesondert im Bericht. Bei eingeschränkter Abdeckung schreibt der Aufruf die Berichte und endet mit Fehlercode 1.

## PräfixstrukturXML lesen und aktualisieren

Die Listen liegen unter `docs/daten/praefixstrukturen/de-bund.xml` und `de-bw.xml`; der Präfixlauf schreibt dorthin. Sie sind die Fortschrittsquelle des normalen Präfixlaufs; Quelldateien und GesetzesXML allein gelten nicht als gespeicherter Befund. Die App nutzt die Präfixstrukturen derzeit nicht und bündelt sie nicht; sie bleiben als Datengrundlage erhalten. Importangebote zeigen keine Normnummer.

Ein `<gesetz>` enthält den Kurztitel und entweder einen Strukturbefund oder einen Ermittlungsstatus. Die Attribute bedeuten:

| Attribut an `<gesetz>` in der PräfixstrukturXML | Gespeicherter Befund / Bedeutung                                                                                                                                                                                                                    | Wirkung in der App                                                  |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `praefixstruktur`                               | Bei erfolgreicher Strukturbestimmung; `paragraph` wird durch Weglassen gespeichert. Weitere Werte: `artikel`, `gliederungsartikel`, `artikel-und-paragraphen`, `regel`, `nummer`, `roemisch`, `arabisch`, `alphabetisch`, `ohne-praefix`, `unklar`. | Keine; die App liest PräfixstrukturXML nicht und bündelt sie nicht. |
| `diagnosegrund`                                 | Bei `unklar`: automatisch festgestellter Befund, keine gesicherte Aussage über die Ursache in der Quelle.                                                                                                                                           | Keine.                                                              |
| `ermittlungsstatus`                             | `gescheitert`: fehlgeschlagener Versuch. `leer`: erfolgreich gelesenes, vollständig elementloses Darstellungsmodell; keine Aussage über den Inhalt der amtlichen Veröffentlichung. Beide stehen ohne Präfixstruktur.                                | Keine.                                                              |
| `fehlerart`                                     | Nur mit `gescheitert`: `identifikation`, `tablink-zeitueberschreitung`, `keine-normen` oder `gesetz-laden`.                                                                                                                                         | Keine.                                                              |

`version="1"`, `normgeber` und `verarbeitungszeit` sichern Format, Zuordnung und Speicherzeitpunkt; sie steuern keine Trefferanzeige. Formatregeln und Beispiel: [PräfixstrukturXML](xml-formate/indizes-und-titel.md#präfixstrukturxml).

Nach dem Import wird die Präfixstruktur aus dem Darstellungsmodell bestimmt. Bei `ohne-praefix` bleibt das Gesetz auch mit Zahleneingabe als Ganzes erreichbar; bei Regel/Nr führen Zahlen über vorhandene Normbezeichnungen zur XML-ID. Die allgemeine Such-, Verweis- und Zitiergrammatik wird nicht erweitert. Die fachliche Bestimmung liegt in [der Präfixstrukturerkennung](../../src/lib/domain/importindex/praefixstruktur.ts).

## Entwicklerlauf nur im Entwicklungsbau

Der [Entwicklerlauf](../../src/lib/import/entwicklerlauf/entwicklerlauf.index.ts) verarbeitet den Startauftrag für Beschaffung, Konvertierung und Präfixauswertung. Startabfrage und Ladeblock in [main.tsx](../../src/main.tsx) laufen nur im Entwicklungsbau (`import.meta.env.DEV`); das Rust-Modul [entwicklerlauf](../../src-tauri/src/commands/entwicklerlauf.rs) und seine Befehle werden nur mit `debug_assertions` gebaut. Das ausgelieferte Programm enthält den Entwicklerlauf nicht und fragt beim Start nicht danach. Das sichert [entwicklerlauf-nur-entwicklungsbau.test.ts](../../scripts/pruefungen/plattform/entwicklerlauf-nur-entwicklungsbau.test.ts).
