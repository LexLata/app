# App-Start und Fensterstart

Ein Hauptfenster lädt Gesetze bei Bedarf. Die Gesetzesdateien bleiben maßgeblich;
das [Suchverzeichnis](abgeleitete-daten.md) dient dem Suchoverlay und den
Gesetzeslisten. Es ist keine Voraussetzung der Sitzungswiederherstellung.

## Datenordner

[Rust](../../src-tauri/src/lib.rs) bestimmt den App-Datenordner. Die Oberfläche
übernimmt den absoluten Pfad einmal über [`datenordner_pfad`](../../src-tauri/src/commands/datenordner.rs),
bevor die fachliche Initialisierung beginnt. Desktop und Android verwenden
`LexLata` unter dem lokalen Datenverzeichnis, iOS verwendet direkt `Documents`. In „Dateien“ erscheint
der Ordner als LexLata, mit Unterordnern wie `gesetze` und `favoriten`. Frühere
Testbestände bleiben an ihren bisherigen Orten.
Für die Dateifreigabe unter iOS und den Android-Dokumentanbieter ist derselbe
Bestand hinterlegt. Relative Pfade und Dateiformate gelten auf allen
Plattformen. Der localStorage liegt außerhalb des Datenordners.

Scheitert die Pfadauflösung, hält die fachliche Initialisierung an. Das
Desktop-Hauptfenster wird vor Anzeige der Fehleransicht zentriert. Die
Fehleransicht erlaubt weitere Versuche, bis der Pfad erfolgreich ermittelt ist.

## Ablauf je Hauptfenster

1. Gespeicherte Fenster- und Tabreferenzen lesen und die Existenz der Dateien
   prüfen. Nachweislich fehlende Gesetze werden nicht wiederhergestellt;
   unbekannte oder unlesbare bleiben als Tabs erhalten. Kein automatischer Import.
2. Tabs mit Gesetzesreferenz und Ladezustand anlegen, Geometrie anwenden und
   Fenster anzeigen. Die Tableiste braucht keine geladenen Darstellungen.
3. Aktiven Tab zuerst laden, danach die übrigen Tabs. Titelabgleich gehört zum
   Laden. Noch nicht geladene Tabs zeigen eine Ladeanzeige im Inhalt.
4. `main` stößt die weiteren Sitzungsfenster an, ohne deren Ladeabschluss
   abzuwarten. Jedes stellt seinen eigenen Zustand her.
5. Das Suchverzeichnis wird gelesen, sobald das Fenster sichtbar ist, sodass die
   gespeicherte Gesetzesliste sofort erscheint, ohne auf das Laden der Tabs zu warten.
   Übertragungen, angefordertes Wiederöffnen eines geschlossenen Tabs und Links
   beim App-Start berücksichtigen; danach die gemeinsamen Startaufgaben anmelden. Auch nach fehlgeschlagenem Startversuch dürfen diese
   Aufgaben beginnen; erfolgreich abgeschlossener Fensterstart ist ein eigener Zustand.
6. Nach erfolgreichem Fensterstart und abgeschlossenem Importindex-Abgleich (auch
   mit nutzbarem Teilbestand) die Importindizes verzögert im Fenster bereithalten,
   bei sichtbarer Suchansicht sofort. Erst bei vollständigem Indexcache Dateistempel
   vergleichen und zuletzt angezeigte Gesetze im Leerlauf vorladen. Fehlt das
   gespeicherte Suchverzeichnis, beginnt das Vorladen erst nach dessen erfolgreichem
   Aufbau, nach fehlgeschlagenem Aufbau gar nicht
   ([Startbarriere](../../src/hooks/app-start/useSuchverzeichnisVorhanden.ts)).
   Nach fehlgeschlagenem Fensterstart laufen die nachrangigen Startschritte weiter;
   die Importindizes werden dann nur bei Bedarf (sichtbare Suchansicht) bereitgehalten
   ([Bereithaltung](../../src/hooks/app-start/useImportindizesBereithalten.ts)).
7. Automatische Gesetzaktualisierung (Einstellungen _Werkzeuge → Gesetze_):
   erste Fälligkeitsprüfung 10 s nach erfolgreichem Fensterstart, sobald
   die Gesetzesliste vorliegt, danach stündlich; nach einem Datei-Import zusätzlich
   eine gezielte Prüfung der übernommenen Gesetze. Datenbank- und Direktweg,
   Fälligkeit und appweite Sperre: [LexLata-Datenbank](datenbank.md#5-wann-aktualisiert-die-app).
8. Automatische Suche nach App-Updates (Einstellung _Allgemein → Automatisch nach Updates
   suchen_, Vorgabe an) als letzter Schritt bei erlaubter Suche: erste Anfrage, wenn der Fensterstart
   abgeschlossen ist, alle gemeinsamen Startaufgaben abgeschlossen sind und der
   erste Durchlauf der automatischen Gesetzaktualisierung dieses Fensters beendet
   oder nicht fällig ist. Das Vorladen im Leerlauf wird nicht abgewartet. Danach
   fragt jedes Hauptfenster stündlich. Rust bestimmt die Fälligkeit je Prozess
   nach Wanduhr, sodass der Ruhezustand mitzählt. Nach der ersten Prüfung gilt
   eine Frist von 24 h ab Prüfbeginn, bei Fehlschlag von 1 h. Liegt die gespeicherte
   Fälligkeit mehr als 24 h in der Zukunft, gilt die Prüfung bei der nächsten
   Anfrage als fällig. Ein Fund erscheint als Update-Banner in allen
   Hauptfenstern; ohne Fund oder bei einem Fehler zeigt die App nichts an.

Rust bestimmt die [Updatezuständigkeit](../../src-tauri/src/commands/app_update/zustaendigkeit.rs)
einmal vor dem ersten WebView. Bei paketiertem oder unbekanntem Windows-Paketkontext
sperrt Rust Suche, Download und Installation von App-Updates. Bei paketiertem Kontext
zeigen die Einstellungen den Store-Hinweis und den Produktlink. Bei unbekanntem
Kontext weisen sie auf die gesperrte Suche hin. DEB und RPM können nach App-Updates
suchen und führen bei einem Fund zum GitHub-Release.

Ein neuer leerer Tab hat keine Gesetzesreferenz; ein ladender oder fehlerhafter
Tab ist nicht leer. Beim Übertragen werden XML-Stellen erst mit dem im Ziel
geladenen Gesetz in Darstellungsstellen übersetzt.

## Links beim Start

Beide Apps nehmen öffentliche Links über die gemeinsame
[Linkannahme](../../src/hooks/useTiefenlinkEmpfang.ts) an. Bis das Startziel
ermittelt ist, hält sie Zustellungen zurück; die jüngste verdrängt die
Start-URL des Systems, die dann nicht mehr gelesen wird. Bis zum Startabschluss
wird dieselbe URL nur einmal verarbeitet. Ungültige Links verwerfen eine
ausstehende Öffnung und erhalten den Formathinweis, beim Öffnen-Link mit
Beispiel (Verwerfen entschieden 07.12.2026, A5;
Beispiel A6). Öffnen-Links werden nie
zurückgehalten und sind nie Startziel: Die Linkannahme reicht sie sofort an die
App weiter, die sie erst nach dem Startabschluss ausführt (am Desktop über den
nativen Empfänger, auf Mobile nach der Wiederherstellung des zuletzt angezeigten
Gesetzes; bis dahin gilt nur der jüngste) ([Öffnen-Links](oeffnen.md#öffnen-links)).
Zustellungen gelten in ihrer Eingangsreihenfolge: Eine verspätete Antwort der
Abfrage der Start-URL wird verworfen, wenn inzwischen ein Link zugestellt wurde,
und ein zurückgehaltener Öffnen-Link entfällt, wenn ihm ein neuerer Link folgt.
Am Desktop ist die Reihenfolge zwischen Öffnen-Links und Gesetzes- oder
Normlinks vor Startende nicht erkennbar, weil beide über verschiedene native
Wege kommen; ein zuerst zugestellter Öffnen-Link verdrängt dann nach dem Start
einen später zugestellten Normlink
([FU-60](funktionsunterschiede.md#tiefenlinks-und-öffnen-links)).

Am Desktop liest nur `main` die Start-URL. Die
[Desktop-Anbindung](../../src/desktop/hooks/useTiefenLinks.ts) öffnet das
Startziel nach der Wiederherstellung: in einem neuen Tab, wenn Tabs
oder der zuletzt geschlossene Tab wiederhergestellt wurden, sonst im aktiven Tab. Ein
Link, der nach der Startzielermittlung, aber vor dem Startende eintrifft, ersetzt
das Startziel und öffnet am Startende mit derselben Tabwahl; ein ungültiger Link
verwirft das Startziel. Links bei laufender App öffnet sie im Standardmodus; das
Zielfenster wählt Rust.

Der [Verlaufsbesitzer](verlauf.md) erhält bei der Desktop-Wiederherstellung
den Starteintrag je geladenem Tab. Das ausdrücklich angeforderte Wiederöffnen
eines geschlossenen Tabs stellt stattdessen dessen gespeicherte Liste und den
Zeiger bereit.

Der fensterlokale Bestand dedupliziert parallele Zugriffe auf dieselbe Referenz.
Gesetze offener Tabs werden nie wegen der Haltegrenze entladen. Vorläufig gelten
50 behaltene Gesetze ohne offenen Tab und 10 vorgeladene Gesetze; endgültige
Werte erfordern Desktopmessungen. Hilfsfenster behalten und vorladen nicht.

## Start auf Mobile

[MobileApp](../../src/mobile/MobileApp.tsx) verwendet denselben Gesetzesbestand.
Der mobile Kaltstart hat drei sichtbare Abschnitte:

1. iOS zeigt das Start-Storyboard, Android den Systemstartbildschirm ab
   Android 12 und darunter einen entsprechenden Fensterhintergrund. In allen
   Varianten erscheint das Logo vor einem hellen oder dunklen Hintergrund
   entsprechend dem Systemfarbschema. Die nativen Logos entstehen aus dem
   [Original-SVG](../../src/assets/lexlata-logo.svg) mit
   `node scripts/werkzeuge/ressourcen/generiere-startlogos.mjs`.
2. Das WebView übernimmt zuerst das gespeicherte Farbschema bzw. das
   Systemfarbschema. Sobald das lokale Tauri-OS-Plugin und das Fensterlabel
   das mobile Hauptfenster bestätigen, erscheint die Frühdarstellung mit
   Logo, „LexLata“ und „Lädt …“. Dies geschieht vor dem Bereitstellen des
   Datenordners und der Markierungs-Startvorbereitung. Der erste React-Render
   ersetzt diese Darstellung vollständig, auch bei einem Startfehler.
3. React zeigt denselben Startbildschirm mit der eingestellten UI-Größe, bis
   die Initialisierung und der Bestandszugriff auf ein Startziel abgeschlossen
   sind. Ein installiertes Startziel erscheint unmittelbar. Muss es importiert
   werden, erscheint die bedienbare Suchansicht als Hauptansicht mit Fortschrittsbanner.
   Bei Warmrückkehr und regulärer Zielnavigation bleibt die vorhandene Ansicht
   bedienbar.

Der native Startbildschirm folgt der Systemdarstellung. Eine davon
abweichende gespeicherte Farbschemawahl ist erst im WebView wirksam.
Das WebView zeigt bis zur sicheren Fensterzuordnung zunächst den Hintergrund.
Beim Datenordnerfehler kann die Pfadauflösung aus der Fehleransicht erneut
versucht werden. Bei einem sonstigen Fehler im mobilen Bootstrap startet
„Erneut versuchen“ das WebView neu, damit auch Modulimporte erneut laufen.

[Die mobile Startsteuerung](../../src/mobile/useMobilerAppStart.ts)
wartet auf den Gesetzesbestand und ermittelt dann über die
[Linkannahme](#links-beim-start) das Startziel. Ein gültiger Link hat
Vorrang vor der Wiederherstellung. Auf den Importindex-Abgleich wartet nur ein
Ziel, das importiert werden muss; installierte Ziele öffnen ohne ihn. Ein Import kann über
sein Fehlerbanner erneut versucht werden. Neuere Ziele lösen den laufenden
Startimport ab und dessen Ergebnis ergänzt weiterhin den Bestand. Ohne
gültiges Startziel wird das zuletzt angezeigte Gesetz mit der gespeicherten
Aktivierung wiederhergestellt, sofern es installiert und lesbar ist; dafür
wird das Suchverzeichnis nicht abgeglichen, sondern nur der Gesetzesordner
aufgelistet. Andernfalls erscheint die Suchansicht als Hauptansicht. Overlay-Stack und
Klappzustand bleiben flüchtig. Nach der ersten Anzeige meldet sich die App für die
[gemeinsamen App-Start-Aufgaben](#gemeinsame-app-start-aufgaben) an; Importindizes
bereithalten und Vorladen folgen wie am Desktop (Schritt 6 oben).

Die [automatische Gesetzesaktualisierung](../../src/hooks/useHintergrundAktualisierung.ts)
prüft die Fälligkeit nach abgeschlossenem Start und Bestandsabgleich,
stündlich und bei Rückkehr in den Vordergrund. Solange die App im Hintergrund
ist, startet sie keine neue automatische Prüfung.

Der mobile [Verlauf](verlauf.md) beginnt beim Kaltstart leer. Auch während
eines Startimports bleibt er leer, solange die Suchansicht als Hauptansicht sichtbar
ist. Das erste bestätigte Gesetz liefert das Startelement. Ein abgelöster
Startimport kann den Bestand ergänzen. Der Eintrag stammt in diesem Fall
vom tatsächlich geöffneten neueren Ziel. Beim warmen Zurückkehren bleiben
Liste, Zeiger, aktives Element und Rückkehrmarke im Arbeitsspeicher.

## Gemeinsame App-Start-Aufgaben

Nach der Fensterinitialisierung (Mobile: nach der ersten Anzeige) meldet sich
jedes Hauptfenster an. Rust vergibt an eines davon den Besitz und verwaltet
ausschließlich den flüchtigen Fortschritt. Die fachliche Arbeit bleibt im
Frontend; Desktop und Mobile führen dieselben Schritte in dieser Reihenfolge aus:

1. Mitgelieferte Importindizes mit den App-Daten abgleichen.
2. Suchverzeichnis anhand der vollständigen Dateistempelliste prüfen; nur bei
   nicht bestätigter Frische mit den Gesetzesdateien abgleichen. Danach wird bei
   Datenbankfreigabe ein fehlender, ungültiger oder versionsfremder Datenbankindex
   unabhängig vom Aktualisierungsintervall nachrangig abgerufen, nur angestoßen und
   ohne Wartepunkt; Fehlschläge bleiben still
   ([Bereitstellung](../../src/lib/import/intern/datenbankzugriff/datenbankindexBereitstellung.ts)).
3. Titelabgleich beim Start: mitgelieferte nichtamtliche Titel für Einträge mit
   `hatNormenOhneTitel` ergänzen, ohne diese Gesetze dafür vollständig zu laden.
4. Markierungsprüfung über ihre unveränderten strengen Prüfpfade und deren
   eigene Abstimmung ausführen; offenen Vollprüfbedarf frisch prüfen.
5. Startbereinigung gespeicherter Gesetzesreferenzen, am Desktop der
   Gesetzeskurzbefehle, auf Mobile der Ausgewählten Gesetze: nur bei frischem
   abgeglichenem Suchverzeichnis, nicht leerem Gesetzesordner und zusätzlich
   einzeln bestätigter fehlender Datei.

Die Schritte ab 2 beginnen im Besitzerfenster erst, wenn dessen erster Versuch,
die Importindizes bereitzuhalten, beendet ist, auch bei Fehlschlag; auf andere
Fenster wird nicht gewartet. Ein teilweise oder nicht gelungener Abgleich der
Importindizes schließt Schritt 1 mit Vorbehalt ab; die übrigen Schritte laufen
weiter; der nächste Bedarf versucht nur die fehlgeschlagenen Importindex-Quellen
erneut ([Vorinstallation](../../src/lib/import/intern/importindexbestand/importindexVorinstallation.ts)).
Ein technischer Fehler der [Startkoordination](../../src/hooks/app-start/startaufgaben.ts)
wird wie ein fehlgeschlagener Schritt nativ gemeldet und ist ebenso wiederholbar. Scheitert ein anderer Schritt, ruhen die Folgeschritte, bis er nach dem
nächsten erfolgreichen Suchverzeichnisabgleich oder bei Besitzerwechsel erneut
läuft.

Schließt das Besitzerfenster, erhält ein anderes angemeldetes Hauptfenster den
noch offenen Schritt. Ohne offenes Hauptfenster bleibt der Fortschritt im
laufenden Prozess erhalten; das nächste übernimmt. Ein veralteter Besitzer
kann keinen Schritt mehr bestätigen. Ein nicht bestätigter Schritt kann erneut
laufen; der Suchverzeichnisabgleich verwendet schon veröffentlichte Einträge.

## Fehler und Grenzen

Die Suchvorbereitung prüft zuerst den gespeicherten vollständigen Stand gegen
eine frische vollständige Dateistempelliste. Sind alle Einträge aktuell und
eindeutig, bleiben Datei und Abschluss unverändert; es gibt keinen Vollabgleich.
Auch eine unverändert nicht lesbare Datei gilt dann als geprüft: Nur sie wird je
Fenster einmal gezielt neu gelesen, damit ihr Befund gemeldet wird. Das gilt auch
nach einem Fenster- oder Programmneustart. Ein Fehler dieses Vergleichs führt in
den bestehenden Abgleich mit seinen Befunden.

Nur ein tatsächlich nötiger Abgleich setzt zunächst `abgeglichen: false` und
durchläuft alle Dateistempel. Unveränderte lesbare Einträge werden wiederverwendet,
auch aus bereits veröffentlichten Teilständen eines unterbrochenen Laufs. Der
Abgleich gibt den Hauptfaden nur nach einem Einlesen oder nach etwa 8 ms frei.
Eine während des Laufs geänderte Datei wird in höchstens drei Runden mit frischem
Dateistempel nachgelesen; bleibt sie geändert, bleibt `abgeglichen: false`.
Vollabgleiche eines Fensters laufen nacheinander, nie parallel; das Lesen des
abgeglichenen Suchverzeichnisses schließt sich einem laufenden Vollabgleich an.
Die Dauer protokolliert `console.info`. Währenddessen kann das Suchoverlay
„Gesetzesliste wird vorbereitet“ anzeigen. Ausdrücklich angeforderte
Wiederholungen behalten den vollständigen Abgleich. Nach dem Ersetzen eines
Gesetzes im Datei-Import wird nur dessen Eintrag geprüft und bei Bedarf allein
seine Datei neu gelesen; Befunde anderer Dateien gehören nicht zum Import.

Fehlende oder ungültige Verzeichnisdateien werden neu aufgebaut. Ein unlesbarer
Ordner bestätigt keine Abwesenheit; Gesetzeskurzbefehle (Desktop) bzw. ausgewählte Gesetze (Mobile) werden deshalb nicht bereinigt.
Beschädigte Gesetze folgen den vorhandenen Sicherungs- und Reparaturwegen.
Ein fehlgeschlagener Titelabgleich lässt das Gesetz ohne diese Ergänzungen
nutzbar. Scheitert die Anmeldung der Bestandsereignisse, wird das Laden im
betroffenen Fenster gesperrt und ein erneutes Öffnen des Fensters empfohlen.
Fehler der gemeinsamen Aufgaben werden protokolliert; ein fehlgeschlagener
Schritt wird nicht als abgeschlossen bestätigt.

Die Volltextsuche gewinnt Suchtext schrittweise aus einzelnen Gesetzen und
zeigt Teilergebnisse; ihr Suchtext bleibt im Fenster. Ein persistenter
Volltextindex und paralleles Parsen sind nicht implementiert. Desktopmessungen
für Startzeit, Speicher und Hauptfadenblockade sowie manuelle Betriebssystemtests
für Links stehen noch aus.

## Einstiegspunkte

- [Fensterinitialisierung](../../src/desktop/hooks/useFensterstartInitialisierung.ts),
  [Sitzungswiederherstellung](../../src/desktop/hooks/fenster/useFensterRestore.ts)
- [Gemeinsame Aufgaben](../../src/hooks/app-start/startaufgaben.ts),
  [Besitz und Fortschritt](../../src-tauri/src/commands/startaufgaben.rs)
- [Importindizes bereithalten](../../src/hooks/app-start/useImportindizesBereithalten.ts),
  [Vorladen](../../src/hooks/app-start/useGesetzeVorladen.ts)
- [Fensterbestand](../../src/lib/gesetz-laden/geladeneGesetze.ts),
  [Titelabgleich](../../src/lib/gesetz-laden/gesetzTitelabgleich.ts),
  [Startbereinigung](../../src/lib/gesetz-laden/startbereinigung.ts)
- [Automatische Gesetzaktualisierung](../../src/hooks/useHintergrundAktualisierung.ts),
  [Automatische Updateprüfung](../../src/desktop/hooks/useAutomatischeUpdatepruefung.ts),
  [App-Update-Zustand und Fälligkeit](../../src-tauri/src/commands/app_update.rs)
