# Importindex, nichtamtliche Titel, Datenbankindex, Grundbestand, PräfixstrukturXML und Verweisaliase

Teil der [XML-Formate](../xml-formate.md).

## Importindex

Bau: [src/lib/import/intern/importindexbestand/importindexSerialisierung.ts](../../../src/lib/import/intern/importindexbestand/importindexSerialisierung.ts). Dateinamen:
`importindizes/de-bund.xml`, `importindizes/de-bw.xml`, `importindizes/eu.xml`.

Ist eine Importindexdatei beim Lesen fehlend oder unbrauchbar, stellt der Zugriff
den geprüften mitgelieferten Standard automatisch wieder her und liest erneut
([importindexZugriff.ts](../../../src/lib/import/intern/importindexbestand/importindexZugriff.ts)).
Bleibt die Datei danach unlesbar, gibt es je Kategorie keinen weiteren automatischen
Versuch: Jeder folgende Zugriff liefert den Teilfehler ohne erneutes Schreiben, bis
dieses Fenster die Kategorie anderweitig schreibt (Dateiimport, „Standard
wiederherstellen“, Aktualisierung) oder die App neu startet. Schreibungen anderer
Fenster heben die Sperre nicht auf. Erfolgreiche Schreibungen werden weiterhin
gemeldet; so entsteht keine Schleife aus Schreibmeldung, Invalidierung des
Suchbestands und erneutem Laden. Ein Öffnen-Link bricht ab, wenn ein geladenes
Angebot ohne zwischenzeitliche Invalidierung nicht aktuell ist (etwa nach Abbau
des Fensters).

Der Importindex Europarecht verwendet die Quelle `eur-lex.europa.eu` und als
`abrufkennung` die CELEX-Nummer des Basisakts. Der mitgelieferte Startstand enthält einen
vollständigen Index; die kuratierte Europa-Liste ersetzt beim Lesen Angebote mit gleicher
CELEX und ergänzt fehlende Akte. Der abgeleitete Kurztitel bleibt im Suchbestand
zusätzlich suchbar; angezeigt wird der kuratierte Kurztitel. Das Referenzverzeichnis
bleibt auf kuratierte Angebote und EMRK beschränkt. Das optionale Attribut
`gesetz/@typ` bezeichnet den Dokumenttyp: `verordnung`, `richtlinie`,
`durchfuehrungsverordnung`, `durchfuehrungsrichtlinie`,
`delegierte-verordnung` oder `delegierte-richtlinie`. Bei kuratierten
Angeboten wird dieser Typ durch die Überlagerung entfernt.

EU-Recht wird aus EUR-Lex importiert. Das Bundle-Verzeichnis
`src-tauri/resources/europa/` enthält ausschließlich `europaKuratiert.json`
(kuratierte EU-Angebote mit CELEX-Abrufkennung) und `EMRK_europarat.xml`
(Kurztitel `EMRK`, Normgeber `europarat`). Das Referenzverzeichnis führt beide
Quellen zusammen; EMRK wird weiterhin aus dem Bundle importiert.

Gebündelte Ressourcen werden nur als einzelne Dateien gelesen, nie als Ordner
aufgelistet: Auf Android liegen sie als APK-Assets vor, die sich nicht auflisten
lassen. Die mitgelieferten Europa-Gesetzesdateien stehen deshalb in einer festen
Liste in [europaVerzeichnis.ts](../../../src/lib/import/intern/importindexbestand/europaVerzeichnis.ts);
eine Prüfung gleicht sie mit dem Bundle-Verzeichnis ab. Nichtamtliche Titel
werden direkt unter dem Dateinamen des Kurztitels gelesen.

Die kuratierte JSON-Liste enthält je Eintrag `celex`, `kurztitel`, optional
`alternativen` und `langtitel`. Alle Pflichtfelder sind nichtleere Zeichenketten;
`alternativen` ist, falls vorhanden, eine nichtleere Liste nichtleerer Zeichenketten.
Jede CELEX-Nummer ist eindeutig. Alle Kurztitel und Alternativbezeichnungen der
Liste sind auch ohne Beachtung von Groß-/Kleinschreibung und äußerem Leerraum
paarweise verschieden. Ein Verstoß verwirft die ganze Liste mit Diagnose;
unbekannte zusätzliche Felder werden ignoriert.

Alternativbezeichnungen betreffen ausschließlich Trefferberechnung und -anzeige der Suchansicht im Normmodus;
Gesetzesreferenzen verwenden weiterhin nur den Kurztitel; die Verweiserkennung nutzt Kurz- und Langtitel sowie ihre eigenen Verweisaliase (`src/lib/domain/verweiserkennung/verweisaliase.xml`), nicht die Alternativbezeichnungen.
Die Trefferberechnung gleicht Kurztitel, vollständige Alternativbezeichnungen und abgeleitete
EU-Namen gleichrangig am Ende der Eingabe ab; der längste passende Name gewinnt.
Nur beim Fund über eine Alternative zeigt die Trefferzeile deren gepflegte Schreibweise.
Normangaben davor bleiben erhalten; Import und Navigation verwenden den Kurztitel.

Die manuelle Prüfung `node scripts/werkzeuge/ressourcen/pruefe-europa-kuratiert.mjs`
prüft Parser, Schema und Format des EU-Startindex, fehlende CELEX-Nummern und
Namenskollisionen mit Bund/BW sowie abgeleiteten EU-Namen. Nach Überlagerung des
echten Startindex prüft sie außerdem jeden Kurztitel und jede Alternative durch
die Suchansicht auf eindeutigen Rechtsakt und passende Anzeige. Sie schreibt den Bericht
nach `.reports/europa-kuratiert-diagnose.txt` und gehört nicht zu `npm run pruefen`.
Die Messung mit dem vollständigen Produktionsbestand bleibt separat aufrufbar:
`node scripts/werkzeuge/messungen/messe-europa-suchzeit.mjs` (Bericht `.reports/eu-suchzeit.json`).

```xml
<?xml version="1.0" encoding="UTF-8"?>
<importindex version="1">
    <infos>
        <quellabrufzeit>2026-08-05T09:52:35Z</quellabrufzeit>
        <letzteNeuerung herkunft="nutzer">2026-08-04T08:20:00Z</letzteNeuerung>
        <normgeber>de-bund</normgeber>
        <datenquelle name="Gesetze im Internet"/>
    </infos>
    <inhalt>
        <gesetz>
            <langtitel>Bürgerliches Gesetzbuch</langtitel>
            <kurztitel>BGB</kurztitel>
            <abrufkennung>bgb</abrufkennung>
        </gesetz>
    </inhalt>
</importindex>
```

Eintrag im Landesrecht BW (Quelle `landesrecht-bw.de`):

```xml
<gesetz>
    <langtitel>Verordnung des Verkehrsministeriums über den Bau und Betrieb von Anschlußbahnen (BOA)</langtitel>
    <kurztitel>BOA</kurztitel>
    <abrufkennung>ABABauV</abrufkennung>
</gesetz>
```

### Lesevertrag der App

Die Wurzel trägt `version="1"`; `<inhalt>` enthält die Gesetzeseinträge.
`<infos>` enthält als direkte Kinder je einmal `<quellabrufzeit>`, `<letzteNeuerung>`,
`<normgeber>` und `<datenquelle>`. Der Normgeber muss zum Index passen. Das Schema erlaubt
Codes aus Kleinbuchstaben und Ziffern mit einzelnen Bindestrichen zwischen
Teilen (`[a-z0-9]+(-[a-z0-9]+)*`), höchstens 20 Zeichen, etwa `de-by`.
Die App unterstützt Importindizes für `de-bund`, `de-bw` und `eu`.
Die Datenquelle trägt den Anzeigenamen als `name` und optional eine bekannte `url`.
Beide Zeitstempel müssen gültige UTC-Werte mit `Z` sein. `<letzteNeuerung>`
darf nicht nach `<quellabrufzeit>` liegen. Die Quellabrufzeit bezeichnet den Beginn
des letzten erfolgreich abgeschlossenen Quellenabrufs. Bei einer Inhaltsänderung
erhalten beide Felder diesen Wert. Bei unverändertem Inhalt wird nur die Quellabrufzeit
erneuert. Standard-Abgleich und Datei-Import vergleichen die Quellabrufzeit.
Ein vorhandener lokaler Index mit fehlenden oder ungültigen Zeitstempeln wird
beim Standard-Abgleich durch den geprüften mitgelieferten Index ersetzt.

Das optionale Attribut `herkunft` an `<letzteNeuerung>` erlaubt `nutzer` für einen
bestätigten direkten Quellenabruf, `standard` für eine Übernahme aus den
mitgelieferten Ressourcen und `datenbank` für eine Übernahme aus der
LexLata-Datenbank. Beim Kopieren nach AppData setzt die Vorinstallation `standard`.
Ein erfolgreicher direkter Quellenabruf setzt auch bei unverändertem Inhalt
`nutzer`. Fehlt das Attribut, nimmt der Leser `nutzer` an.

| Angabe                | Bedeutung im Lesevertrag                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------- |
| `<kurztitel>`         | Nichtleerer Kurztitel für Trefferberechnung, Anzeige und Gesetzesreferenz.                  |
| `<langtitel>`         | Langtitel für Anzeige und Trefferberechnung; darf leer sein.                                |
| `<abrufkennung>`      | Nichtleere Kennung, unter der die Datenquelle das Gesetz zum Abruf bereithält; siehe unten. |
| `gesetz/@typ`         | Optionaler EU-Dokumenttyp mit den oben genannten sechs Werten.                              |
| `<infos>/<normgeber>` | Normgeber des gesamten Index; wird den gelesenen Angeboten zugeordnet.                      |

Die Abrufkennung ist bei Gesetze im Internet der Verzeichnisname (`bgb`),
bei Baden-Württemberg das Permalink-Kürzel ohne `_BW` (`ABABauV`), bei EU-Recht
die CELEX-Nummer des Basisakts. Bei einer mitgelieferten Ressource wie EMRK ist
sie deren Dateiname. Die Importer bilden daraus den jeweiligen Abruf.
Die Abrufkennung ist **nicht je Eintrag eindeutig**: Ein BW-Permalink kann
mehrere gültige Fassungen mit unterschiedlichen Titeln bereitstellen.
Bei neu gefundenen BW-Einträgen ohne guten Permalink kann ausnahmsweise der
vollständige Link `https://www.landesrecht-bw.de/perma?d=…` mit
`permalinkArt="schlecht"` stehen; dieser Befund verlangt manuelle Prüfung.

### Pflegeattribute

Die folgenden Angaben nutzt nur die Erstellung und Aktualisierung des Index.
Der schlanke App-Leser wertet sie nicht aus; attributerhaltende BW-Abgleiche
bewahren sie. BW-Abgleiche nutzen `bwZusatz` zusätzlich zur Sortierung.

| Attribut und Ort                    | Bedeutung                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gesetz/@kurztitelArt="nummeriert"` | Informative Kennzeichnung eines nummerierten, schlecht auffindbaren Kurztitels.                                                                                                                                                                                                                                                                          |
| `gesetz/@permalinkArt="schlecht"`   | Das Nachladen des guten BW-Permalinks ist fehlgeschlagen; die Abrufkennung enthält noch den ursprünglichen vollständigen Link.                                                                                                                                                                                                                           |
| `gesetz/@duplikatArt`               | `eg`: Bei gleicher Abrufkennung und gleichem Langtitel wurde die mit `EG` beginnende Variante behalten, die mit `EG` endende verworfen (Bund). `unaufgeloest`: Weitere Einträge derselben Abrufkennung bleiben erhalten und sind zur Prüfung markiert.                                                                                                   |
| `gesetz/@duplikatVon`               | Zusammen mit `duplikatArt`: Kurztitel des verworfenen Eintrags (`eg`) beziehungsweise des ersten Eintrags derselben Abrufkennung (`unaufgeloest`).                                                                                                                                                                                                       |
| `kurztitel/@bwZusatz`               | Vom ursprünglichen Kurztitel abgetrennter Zusatz wie `BW 2013`; der Elementtext enthält nur den gekürzten Kurztitel.                                                                                                                                                                                                                                     |
| `kurztitel/@kurztitelDuplikat`      | Abrufkennung eines anderen Eintrags, dessen Kurztitel mit dem nach Abtrennung des BW-Zusatzes gekürzten Titel kollidiert.                                                                                                                                                                                                                                |
| `kurztitel/@kurztitelOriginal`      | Unkorrigierter Kurztitel vor einer hinterlegten Titelkorrektur, gegebenenfalls bereits ohne BW-Zusatz.                                                                                                                                                                                                                                                   |
| `aktualisierung`                    | Am `<gesetz>` kennzeichnet `neu` eine Ergänzung. An geänderten `<kurztitel>`- und/oder `<langtitel>`-Elementen bezeichnet `kurztitel`, `langtitel` oder `beide` die geänderten Felder. `leerzeichen-entfernt` am Langtitel kennzeichnet die automatische Bereinigung von Leerzeichenfehlern. Der gemeinsame Indexschreiber erzeugt diese Hinweise nicht. |
| `gesetz/@moeglicherweiseEntfernt`   | Datum (`YYYY-MM-DD`), seit dem der BW-Abgleich einen bisherigen Eintrag nicht mehr gefunden hat. Ein Wiederauftauchen beziehungsweise eine zugeordnete Umbenennung entfernt den Hinweis; der Eintrag wird nicht automatisch gelöscht.                                                                                                                    |

## Nichtamtliche Titel

Nur Parse, die App baut diese Dateien nie: [src/lib/persistenz/gesetz/nichtamtliche-titel/nichtamtlicheTitelSpeicher.ts](../../../src/lib/persistenz/gesetz/nichtamtliche-titel/nichtamtlicheTitelSpeicher.ts).
Quelle: Ressourcen-Content unter `src-tauri/resources/nichtamtliche-titel/{normgeber kleingeschrieben}/{Kurztitel kodiert}.xml`
oder Datei-Import. In AppData liegen sie unter
`nichtamtliche-titel/{Kurztitel}_{Normgeber}-nichtamtliche-titel.xml`.
Speicheroperationen erhalten die vollständige Gesetzesreferenz.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<nichtamtlicheTitel version="1">
    <infos>
        <gesetz normgeber="de-bund">BGB</gesetz>
        <geaendert>2026-05-26T00:00:00Z</geaendert>
    </infos>
    <inhalt>
        <norm>
            <bezeichnung>§ 433</bezeichnung>
            <titel>Kaufvertrag</titel>
        </norm>
    </inhalt>
</nichtamtlicheTitel>
```

- `<bezeichnung>` steht in voller Form (`§ 433`, `Art. 229 § 3`).
- Wurzel `nichtamtlicheTitel` (CamelCase-Ausnahme). `<geaendert>` ist der
  Bearbeitungszeitpunkt (Zeitstempelformat wie überall) und heißt nicht
  `<verarbeitungszeit>`, weil die App die Datei nicht erzeugt, sondern
  gepflegten Content übernimmt. Der Parser wertet das Feld nicht aus.
- Der Parser prüft `infos/gesetz` gegen das erwartete Gesetz, um fremden oder
  fehlzugeordneten Titelbestand zurückzuweisen; der Normgeber muss exakt und der Kurztitel
  ohne Beachtung der Groß-/Kleinschreibung übereinstimmen.

## Datenbankindex

Der Datenbankindex verzeichnet veröffentlichte GesetzesXMLs und bestätigte Importindizes.
Abgleichsregeln und Abläufe: [LexLata-Datenbank](../datenbank.md).
Leser und Schreiber prüfen das Format im [Datenbankvertrag](../../../src/lib/import/intern/datenbankvertrag/datenbankvertrag.index.ts).
Die im Datenrepository veröffentlichten Importindizes tragen nur `<letzteNeuerung>`
ohne `herkunft` und keine `<quellabrufzeit>`; die bestätigte Q steht im Datenbankindex.
Bei der Übernahme ergänzt die App Q und setzt `herkunft="datenbank"`
([importindexErstellung.persistenz.ts](../../../src/lib/import/intern/importindexbestand/importindexErstellung.persistenz.ts)).

```xml
<?xml version="1.0" encoding="UTF-8"?>
<datenbankindex version="1">
    <infos>
        <verarbeitungszeit>2026-10-05T04:12:00Z</verarbeitungszeit>
    </infos>
    <inhalt>
        <gesetz>
            <kurztitel>BGB</kurztitel>
            <normgeber>de-bund</normgeber>
            <letzteNeuerung>2026-08-14T09:00:00Z</letzteNeuerung>
            <quellabrufzeit>2026-10-05T04:00:00Z</quellabrufzeit>
        </gesetz>
        <gesetz>
            <kurztitel>DSGVO</kurztitel>
            <normgeber>eu</normgeber>
            <angebot fassung="konsolidiert" stichtag="2025-01-01">
                <letzteNeuerung>2026-09-10T09:00:00Z</letzteNeuerung>
                <quellabrufzeit>2026-10-05T03:00:00Z</quellabrufzeit>
            </angebot>
        </gesetz>
        <importindex>
            <normgeber>de-bund</normgeber>
            <letzteNeuerung>2026-10-04T09:00:00Z</letzteNeuerung>
            <quellabrufzeit>2026-10-05T02:00:00Z</quellabrufzeit>
        </importindex>
    </inhalt>
</datenbankindex>
```

- Der Index hat `version="1"`, `<infos>` mit der `<verarbeitungszeit>` des Index und
  `<inhalt>` mit den Einträgen. Die zulässigen Normgeber sind `de-bund`, `de-bw` und `eu`.
- Ein Gesetz hat einen Eintrag je Gesetzesreferenz. Bei Bund und BW stehen
  `<letzteNeuerung>` und `<quellabrufzeit>` direkt im Gesetzeseintrag. Bei EU-Recht
  stehen sie in jedem `<angebot>`. Jede Fassungsart kann je Gesetz einmal angeboten
  werden. Die zulässigen Werte sind `original`, `konsolidiert` und
  `konsolidiert-mit-erwaegungsgruenden`. Die konsolidierten Angebote tragen
  zusätzlich den Stichtag in der Form `YYYY-MM-DD`.
- Ein bestätigter Importindex hat je Normgeber einen eigenen Eintrag mit beiden
  Zeitstempeln. `<letzteNeuerung>` kennzeichnet die jüngste festgestellte
  Inhaltsänderung. `<quellabrufzeit>` kennzeichnet den Beginn des jüngsten
  erfolgreichen Originalquellenabrufs, der diesen Inhalt bestätigt. Beide Werte
  sind sekundengenaue UTC-Zeitstempel (`YYYY-MM-DDTHH:mm:ssZ`). Die
  Quellabrufzeit ist gleich oder später als die letzte Neuerung. Der Leser
  weist zukünftige Angaben ab.
- Der Gesetzespfad ergibt sich aus dem Normgeber und dem kodierten Kurztitel als
  XML-Dateiname. Bei EU-Recht steht zwischen Normgeber und Dateiname zusätzlich
  die Fassungsart. Die Importindizes liegen unter `importindizes/<normgeber>.xml`.
  Beim Aufbau der URL werden die Segmente des Repository-Pfads einzeln kodiert.

## Grundbestand

Kuratierte Liste der wichtigsten Gesetze je Normgeber für den
[Entwicklerlauf](../entwicklerlauf.md) und die Datenbank. Der [Leser](../../../src/lib/import/intern/datenbankvertrag/grundbestandLesen.ts)
prüft die Liste. Der [Entwicklerlauf](../../../scripts/werkzeuge/entwicklerlauf/grundbestand.ts)
gleicht sie mit den Importangeboten ab.
Ablageort frei wählbar; mitgeliefert: [docs/doku/testdaten/grundbestand.xml](../testdaten/grundbestand.xml).

```xml
<?xml version="1.0" encoding="UTF-8"?>
<grundbestand version="1">
    <infos>
        <geaendert>2026-11-18T12:00:00Z</geaendert>
    </infos>
    <inhalt>
        <de-bund>
            <gesetz>BGB</gesetz>
        </de-bund>
        <de-bw>
            <gesetz>LBO</gesetz>
        </de-bw>
        <eu>
            <gesetz>DSGVO</gesetz>
        </eu>
    </inhalt>
</grundbestand>
```

- Pflicht: `version="1"`, `<infos>` mit genau einem `<geaendert>` (von Hand gepflegter
  Zeitpunkt der letzten inhaltlichen Änderung der Liste; UTC mit `Z`, sekundengenau) und genau ein `<inhalt>`.
  Weitere Elemente in `<infos>` sind als Zusatzangaben zulässig.
- `<inhalt>` enthält höchstens je einmal `<de-bund>`, `<de-bw>` und `<eu>`;
  die Elementnamen entsprechen den Normgebercodes. Ein fehlendes Normgeberelement
  bedeutet, dass dieser Normgeber nicht verarbeitet wird. Andere Elemente sind unzulässig.
- Je Gesetz ein `<gesetz>` mit nichtleerem Kurztitel als Text. Innerhalb eines
  Normgebers sind die Kurztitel ohne Beachtung der Groß-/Kleinschreibung paarweise verschieden.
- Der Leser ist streng: Jeder Verstoß verwirft die ganze Liste mit Diagnose.
- Abgleich: Jeder Kurztitel muss für `de-bund` und `de-bw` genau einmal im
  jeweiligen Importindex stehen, für `eu` in der kuratierten Europa-Liste
  (Vergleich ohne Groß-/Kleinschreibung). Fehlende und mehrdeutige Kurztitel werden
  gemeldet; verwendet wird die Schreibweise des Importindex.

## PräfixstrukturXML

Leser und Schreiber, nur für den Entwicklerlauf (`praefixstrukturen`, `praefixdiagnose`):
[src/lib/import/intern/praefixstruktur/praefixstrukturXml.ts](../../../src/lib/import/intern/praefixstruktur/praefixstrukturXml.ts).
Die Dateien liegen unter `docs/daten/praefixstrukturen/de-bund.xml`
beziehungsweise `de-bw.xml`. Die App nutzt sie derzeit nicht und bündelt sie
nicht; sie bleiben als Datengrundlage erhalten. Importangebote zeigen keine
Normnummer; installierte Gesetze bestimmen ihre Präfixe aus dem Gesetzesinhalt.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<praefixstrukturen version="1">
    <infos>
        <verarbeitungszeit>2026-10-13T10:00:00Z</verarbeitungszeit>
        <normgeber>de-bund</normgeber>
    </infos>
    <inhalt>
        <gesetz>BGB</gesetz>
        <gesetz praefixstruktur="gliederungsartikel">EGBGB</gesetz>
        <gesetz praefixstruktur="artikel">GG</gesetz>
        <gesetz ermittlungsstatus="leer">LeerG</gesetz>
        <gesetz praefixstruktur="regel">KVR</gesetz>
        <gesetz praefixstruktur="nummer">PreisLS</gesetz>
        <gesetz praefixstruktur="unklar" diagnosegrund="nur-sonstige-bezeichnungen">UnklarG</gesetz>
    </inhalt>
</praefixstrukturen>
```

- Ein `<gesetz>` enthält den Kurztitel aus dem Importindex und entweder einen
  Strukturbefund oder den Ermittlungsstatus `leer`. Nur bei einem
  Befund bedeutet fehlendes `praefixstruktur` den Wert `paragraph`; weitere
  Werte: `artikel`, `gliederungsartikel`, `artikel-und-paragraphen`, `regel`,
  `nummer`, `roemisch`, `arabisch`, `alphabetisch`, `ohne-praefix`, `unklar`.
  Die Attribute haben keine Wirkung in der App. BW darf keine
  Gliederungsartikel enthalten.
- Pflicht sind Version 1, je ein direktes `infos` und `inhalt`, im Kopf je
  ein `normgeber` und `verarbeitungszeit`. Das Schema erlaubt dieselben Normgeber-Codes wie der Importindex, etwa
  `de-by`. Die App unterstützt weiterhin ausschließlich `de-bund` und `de-bw`;
  ihr Leser verlangt den exakt zum erwarteten Dateinamen passenden Normgeber. Die Verarbeitungszeit ist
  UTC mit `Z`, sekundengenau; sie ändert sich nur bei inhaltlicher Änderung.
- `ermittlungsstatus` und `diagnosegrund` sind Werkzeugstatus,
  keine Aussagen über die Gültigkeit oder Vollständigkeit des amtlichen Textes.
  `ermittlungsstatus="leer"` bedeutet ein erfolgreich gelesenes, vollständig
  elementloses Darstellungsmodell und steht ohne Präfixstruktur. Fehlgeschlagene
  Ermittlungen werden nicht gespeichert; das Gesetz bleibt ohne Eintrag.
- `diagnosegrund` steht optional bei `praefixstruktur="unklar"` und bezeichnet
  den automatisch festgestellten Befund: `keine-elemente`, `nur-ueberschriften`,
  `keine-zaehlbaren-normen`, `unbezeichnete-normen`,
  `nur-sonstige-bezeichnungen`, `gemischte-praefixe` oder
  `sonstige-bezeichnungen`. Er hat keine eigene Suchwirkung und ist keine
  gesicherte Aussage über die Ursache in der Quelle.
- Der Standardwert „Paragraph“ wird durch Weglassen von `praefixstruktur`
  geschrieben; `praefixstruktur="paragraph"` ist im Schema nicht zulässig.
- Schlüsselvergleich ohne Beachtung der Groß-/Kleinschreibung; ein umbenannter
  Kurztitel gilt wieder als ungeprüft. Der Schreiber sortiert nach
  kleingeschriebenem Kurztitel, bei Gleichheit nach Original; verglichen wird
  in einfacher Zeichenreihenfolge ohne Spracheinstellungen.
- Der Leser ignoriert leere Kurztitel und liest bei Duplikaten den ersten
  Eintrag mit Warnung. Ein unbekannter Attributwert ergibt `unklar` mit
  Warnung. Falsche Version, falscher Normgeber, ungültiger Kopf oder
  Gliederungsartikel in BW machen die Datei ungültig. Unbekannte Elemente
  werden ignoriert; bekannte Einträge werden nur als direkte Kinder gelesen.
- Das Schema prüft den gültigen Formatbestand; Ressourcenprüfungen prüfen
  zusätzlich Dateinamen, Normgeber, Duplikate und Sortierung; die
  Schemaversionsprüfung (`npm run pruefen:ressourcen-schemaversion`) prüft
  `docs/daten/praefixstrukturen/`. Ein fehlendes Verzeichnis ist erlaubt. Begriff: [Glossar](../../GLOSSAR.md);
  Bestimmung: [praefixstruktur.ts](../../../src/lib/domain/importindex/praefixstruktur.ts).

## Verweisaliase

Redaktioneller, mit der App ausgelieferter Bestand zusätzlicher Gesetzesbezeichnungen
nur für die Verweiserkennung: [src/lib/domain/verweiserkennung/verweisaliase.xml](../../../src/lib/domain/verweiserkennung/verweisaliase.xml).
Formatbesitzer und Leser: [verweisaliasXML.ts](../../../src/lib/domain/verweiserkennung/verweisaliasXML.ts).
Kein Bestandteil des Importindex und kein Suchbegriff der Suchansicht.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<verweisaliase version="1">
    <gesetz kurztitel="SGB 8" normgeber="de-bund">
        <alias>Achtes Buch Sozialgesetzbuch</alias>
        <alias>SGB VIII</alias>
    </gesetz>
</verweisaliase>
```

- Pflicht: `version="1"`; je Gesetz ein `<gesetz>` mit vollständiger Gesetzesreferenz
  (`kurztitel`, `normgeber`) und mindestens einem nichtleeren `<alias>`.
- Der Leser ist streng und ohne Erweiterungspunkte: Andere Elemente, Attribute oder
  Text außerhalb eines Alias verwerfen den ganzen Bestand mit sichtbarer Meldung.
- Aliasziele, die in der jeweiligen Referenzgrundlage fehlen, werden gemeldet, nicht erfunden.
  Dieselbe Bezeichnung für mehrere Gesetze wird wie gleichnamige Titel nach der
  Normgeber-Rangfolge entschieden oder bleibt mehrdeutig.
