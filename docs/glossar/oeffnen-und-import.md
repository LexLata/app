# Glossar: Öffnen und Import

Ergänzt `docs/GLOSSAR.md` (Suchansicht, Importindex, Präfixstruktur).

## Suchergebnis

- Treffer = Ergebnis im Normmodus: entweder ein installiertes Gesetz oder ein Importangebot
- installiertes Gesetz = bereits importiertes, lokal vorhandenes Gesetz
- Importangebot = Treffer für einen noch nicht installierten Rechtstext, der aus dem Importindex stammt und über den Normmodus importiert werden kann
- Suchanfrage = Eingabe im Normmodus; besteht aus Normeingabe, Gesetzeseingabe oder beidem, z. B. „433 bgb“
- Normeingabe = Teil der Suchanfrage, der die Norm bezeichnet, z. B. 433, 229 3 oder e25
- Hauptnorm = Norm mit Normpräfix (§, Art., Can., Regel, Nr.). Sie wird über ihre ganze Normzahl gefunden. Abgrenzung: Nebennorm, Erwägungsgrund
- Nebennorm = Norm ohne Normpräfix, zB Anlage 1, Anhang 1 oder Muster 1. Sie wird nur über die erste Zahl ihrer Bezeichnung gefunden. Abgrenzung = Hauptnorm, Erwägungsgrund
- Gesetzeseingabe = Teil der Suchanfrage, der das Gesetz bezeichnet (Kurz- oder Langtitel oder ein Teil davon), z. B. bgb; Abgrenzung: Gesetzesangabe
- Zahlentitel = Gesetzestitel, der aus Zahlen besteht oder mit Zahlen beginnt, z. B. „2004/38/EG“; wird durch den Importindex als Gesetz identifiziert
- Gesetzesrangliste = redaktionell festgelegte Liste wichtiger Gesetze, die hauptsächlich die Reihenfolge der Importangebote bestimmt
- PräfixstrukturXML = enthält für einen Normgeber die Präfixstruktur geprüfter Gesetze; von der App aktuell nicht genutzt
- Öffnen-Link = öffentlicher Link lexlata://oeffnen/<Text>, der dieselbe Auflösung wie der Normmodus auslöst

## Import

- Quelldatei = von einer Datenquelle abgerufene Datei, aus der GesetzesXML erzeugt wird
- Datenquelle = Fundort digitaler Gesetzesdaten, aus denen LexLata GesetzesXMLs oder Importindizes erzeugt. Abgrenzung: Fundstelle (amtliche Veröffentlichung, nie eine Internetadresse)
- Originalquelle = Datenquelle, aus der die ursprünglichen digitalen Gesetzesdaten stammen.
- Drittquelle = Datenquelle, die Daten einer Originalquelle bereitstellt.
- Erstimport = Import eines noch nicht installierten Gesetzes über den Normmodus; Abgrenzung: Aktualisierung (`aktualisierung.md`)
- Abrufkennung = Kennung, unter der eine Datenquelle ein Gesetz zum Abruf bereithält (Verzeichnisname bei Gesetze im Internet, Permalink-Kürzel in Baden-Württemberg, CELEX-Nummer bei EU-Recht, Dateiname bei mitgelieferten Ressourcen); nicht je Importindex-Eintrag eindeutig
- Nachbereitung = Sätze und Verweise im GesetzesXML taggen
- Datei-Import = Import ausgewählter oder abgelegter Dateien über „Dateien importieren“, im Unterschied zum Import über den Normmodus
- Importkonflikte = Bereich der Datei-Import-Oberfläche, in dem die noch offenen Konflikte zur Entscheidung stehen
- Importbericht = die Ergebnisübersicht eines Datei-Imports

## Verweistagging

- Verweistagging = Erkennen und Taggen von Verweisen im Normtext eines GesetzesXML.
- Eigenverweis = getaggter Verweis auf eine Norm desselben Gesetzes.
- Fremdverweis = getaggter Verweis auf eine Norm eines anderen Gesetzes; enthält die Gesetzesreferenz.
- Gesetzesbezeichnung = Kurztitel, Langtitel oder Verweisalias, unter dem die Verweiserkennung ein Gesetz kennt; Abgrenzung: Gesetzesangabe (Fundstelle im Text)

## EU-Recht

- CELEX-Nummer = eindeutige, unveränderliche Kennung eines EU-Rechtsakts (z. B. 32016R0679); dient im Importindex Europarecht als Abrufkennung des Basisakts
- Basisakt = der ursprünglich veröffentlichte EU-Rechtsakt; seine CELEX-Nummer bleibt auch nach Änderungen gleich
- konsolidierte Fassung (EU) = vom Amt für Veröffentlichungen erstellter, rechtlich unverbindlicher Text des Basisakts mit allen Änderungen; hat eine eigene CELEX-Nummer mit Datum
- konsolidierte Fassung mit Erwägungsgründen (EU) = konsolidierte Fassung (EU), der die Erwägungsgründe aus dem Originaltext (EU) vorangestellt sind, soweit sie in der konsolidierten Fassung fehlen
- Originaltext (EU) = Wortlaut des Basisakts, wie er im Amtsblatt veröffentlicht wurde (mit Erwägungsgründen, ohne spätere Änderungen)
- Fassungsart (EU) = Originaltext (EU), konsolidierte Fassung (EU) oder konsolidierte Fassung mit Erwägungsgründen (EU); die gewünschte Fassungsart folgt aus der Einstellung „Fassung bei Import und Aktualisierung“
- Fassungsblockade = bei der Aktualisierung ist eine konsolidierte Fassung (EU) verfügbar, aber nicht mit den gewünschten Erwägungsgründen; die App behält die installierte Fassungsart bei und weist darauf hin
- Formex = XML-Format, in dem EU-Rechtsakte bei EUR-Lex vorliegen; einzige Quelle für den EU-Import
- Durchführungsrechtsakt = Durchführungsverordnung oder -richtlinie der Kommission; ist im Importindex Europarecht enthalten, wird im Normmodus standardmäßig ausgeblendet
- kuratierte Kurztitel = von Hand gepflegte Liste, die bestimmten EU-Rechtsakten einen eigenen Kurztitel zuordnet; überlagert die aus der CELEX-Nummer abgeleiteten Kurztitel im Importindex Europarecht
