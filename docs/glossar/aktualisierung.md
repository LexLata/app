# Glossar: Aktualisierung

Ergänzt `docs/GLOSSAR.md`: wie installierte Gesetze und Importindizes aktuell bleiben, einschließlich LexLata-Datenbank und deren Pflege. Erstmaliger Import und EU-Fassungen: `oeffnen-und-import.md`.

## Zeitstempel und Schutz

- Quellabrufzeit (Q) = Beginn des letzten erfolgreichen Abrufs aus der Originalquelle, der den Inhalt eines Gesetzes oder Importindex bestätigt hat; in der Bedienoberfläche „Zuletzt geprüft“. Abgrenzung: Letzte Neuerung; kein amtliches Fassungsdatum
- Letzte Neuerung (N) = Beginn des Abrufs, bei dem zuletzt eine inhaltliche Änderung festgestellt wurde. Abgrenzung: Quellabrufzeit (auch bei unverändertem Inhalt fortgeschrieben)
- Importweg = Weg, auf dem der aktuelle Inhalt eines Gesetzes übernommen wurde: Datenbankweg oder Direktweg; nur in den Gesetzesinfos angezeigt. Abgrenzung: Datenquelle (bleibt auch beim Datenbankweg die Originalquelle)
- Herkunft (Importindex) = Weg der letzten erfolgreichen Übernahme oder Prüfung eines Importindex: mitgelieferter Standard, Aktualisierung durch den Nutzer aus Originalquellen oder LexLata-Datenbank
- Aktualisierungsschutz = Ausnahme eines Gesetzes (geschütztes Gesetz) von automatischer Aktualisierung und Sammelaktualisierung, weil im GesetzesXML Quellabrufzeit und Letzte Neuerung fehlen

## LexLata-Datenbank

- LexLata-Datenbank = öffentliches Datenrepository mit täglich gepflegten, fertig nachbereiteten GesetzesXMLs, Importindizes und dem Datenbankindex; vollständig abschaltbar. Abgrenzung: Originalquelle
- Datenbankindex = Verzeichnis der in der LexLata-Datenbank veröffentlichten Gesetze, EU-Fassungen und Importindizes mit Q und N je Datenbankangebot (Ist). Abgrenzung: Grundbestand (Soll), Importindex (Quellenverzeichnis)
- Datenbankangebot = Eintrag des Datenbankindex für ein Gesetz, eine EU-Fassungsart oder einen Importindex. Abgrenzung: Importangebot (Treffer aus dem Importindex)

## Wege und Vorgänge

Jeder Vorgang (wer auslöst) nutzt einen oder beide Wege (woher der Stand kommt), z. B. „Sammelaktualisierung auf dem Datenbankweg“.

- Aktualisierung (Gesetze) = Prüfen eines installierten Gesetzes oder Importindex auf einen neueren Stand und dessen Übernahme. Abgrenzung: App-Update, Erstimport
- Datenbankweg = Bezug des Stands aus der LexLata-Datenbank: Datenbankindex prüfen, Dateien nur bei Bedarf laden. Abgrenzung: Direktweg
- Direktweg = Bezug des Stands durch Abruf und Verarbeitung aus der Originalquelle. Abgrenzung: Datenbankweg
- Einzelaktualisierung = vom Nutzer ausgelöste Aktualisierung eines einzelnen Gesetzes; stets Direktweg
- Sammelaktualisierung = vom Nutzer ausgelöste Aktualisierung der angezeigten Treffer in „Gesetze aktualisieren“; bevorzugt den Datenbankweg, geschützte Gesetze werden übersprungen
- automatische Aktualisierung = von der App nach Intervall ausgelöste Aktualisierung; je Weg ein eigener Lauf mit eigenem Intervall, der Lauf auf dem Datenbankweg prüft auch die Importindizes; appweit höchstens ein Lauf zugleich, auch bei mehreren Fenstern
- gezielte Prüfung = Aktualisierung der durch einen Datei-Import neu übernommenen oder ersetzten ungeschützten Gesetze mit alter Quellabrufzeit, unmittelbar nach dem Import. Abgrenzung: automatische Aktualisierung (verschiebt keine Betriebszeitpunkte)
- Aktualitätsgrenze (G) = Alter der Quellabrufzeit, bis zu dem ein Gesetz für den Direktweg als aktuell gilt: halbes Intervall des Direktwegs, höchstens 72 Stunden
- Direktkandidat = ungeschütztes Gesetz, das ein fälliger automatischer Lauf auf dem Direktweg prüft, weil seine Quellabrufzeit älter als die Aktualitätsgrenze, unbekannt, ungültig oder in der Zukunft ist
- Betriebszeitpunkt = einer der zwei gespeicherten Zeitpunkte des letzten ausreichend erfolgreichen automatischen Laufs je Weg; bestimmt die Fälligkeit. Abgrenzung: Einstellung (wird nicht exportiert oder zurückgesetzt)

## Datenbankpflege

- Betreiber = wer die LexLata-Datenbank einrichtet, die Läufe beobachtet und Prüf-PRs freigibt
- Grundbestand = kuratierte Liste der wichtigsten Gesetze je Normgeber (Soll); Grundlage für Entwicklerlauf und Gesetzespflege; App-Repository und Datenrepository führen je einen eigenen. Abgrenzung: Datenbankindex (Ist)
- Gesetzespflege = Cloud-Workflow, der die Gesetze des Grundbestands abruft, verarbeitet und veröffentlicht. Abgrenzung: Importindexpflege
- Importindexpflege = eigenständiger Cloud-Workflow, der die Importindizes erstellt und veröffentlicht
- Laufbericht = dauerhaft im Datenrepository abgelegter Bericht eines Laufs mit Mengen, Fehlern, Änderungen und Dauer; Betriebsnachweis, keine Eingabe späterer Läufe
- Plausibilitätsprüfung = grober Vergleich eines Ergebnisses mit dem veröffentlichten Altstand (bei Gesetzen Zeichenlänge und Satzüberlappung, bei Importindizes Anzahl und Überlappung der Einträge); Ergebnisse, die sie nicht bestehen (auffällig), kommen in den Prüf-PR statt automatisch veröffentlicht zu werden. Erkennt grobe Fehler, garantiert keine fachliche Richtigkeit
- Prüf-PR = Pull Request im Datenrepository mit den auffälligen oder erstmals veröffentlichten Ergebnissen eines Laufs zur Freigabe durch den Betreiber; höchstens einer je Lauf
- Erstfreigabe = Freigabe des ersten veröffentlichten Bestands eines Normgebers bzw. eines Importindex über einen Prüf-PR statt automatischer Veröffentlichung
