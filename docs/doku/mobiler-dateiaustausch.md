# Mobiler Dateiaustausch

Der native Adapter verarbeitet die im Systemdialog gewählten Dokumente und
gibt vorbereitete XML- und ZIP-Dateien an einen Systemdialog aus. Seine
Tauri-Befehle stehen nur der Haupt-WebView auf Mobile zur Verfügung. Die
mobile Oberfläche stellt Import und Export auch in regulären Builds bereit.
Der Anbieter für den LexLata-Datenordner und
die Desktop-Dateidialoge arbeiten unabhängig davon.

## Import und Export

**Import / Export** im Menü öffnet ein Vollbildoverlay.
Der Kopf bleibt stehen. Import und Export liegen im selben Scrollbereich.
**Dateien auswählen** öffnet die native Mehrfachauswahl. Cmd/Strg+Umschalt+I
benutzt denselben Einstieg. Cmd+E auf iOS und iPadOS bzw. Strg+E auf Android
öffnet das Overlay mit Fokus im Exportabschnitt. Die Auswahl lässt sich mit
Touch oder per Tastaturfokus und Leertaste bedienen.

Die Exportauswahl verwendet die gemeinsame Aufbereitung für einzelne XML-Dateien
und ZIP-Archive. Einstellungen enthalten die auf Mobile unterstützten Werte
mit der Herkunft `mobile`. **Importindizes** gibt die bereits vorhandenen
Dateien für Bund, Baden-Württemberg und EU einschließlich ihrer Metadaten aus.
Fehlende oder unlesbare Dateien werden übersprungen. Die Exportaktion erzeugt
keine Importindizes und installiert keine Standarddateien. **Ausgewählte Gesetze**
gibt die gespeicherte XML-Datei unverändert aus. **Vollständige Sammlung**
enthält auf Mobile die gemeinsamen Bestände und vorhandene Ausgewählte Gesetze.
Die vollständige Desktop-Sammlung enthält neben den gemeinsamen Beständen die
vorhandenen Gesetzeskurzbefehle.

Die gemeinsame Datei-Importverarbeitung prüft die Plattformart für jede
erkannte XML-Datei. Mobile unterstützt Ausgewählte Gesetze, Desktop
Gesetzeskurzbefehle. Bei Dateien der jeweils anderen Sammlung nennt der
Importbericht die Datei und gegebenenfalls ihren Pfad im Archiv. Die
Verarbeitung der übrigen Dateien läuft weiter. Der Import von Einstellungen
setzt eine gültige Plattformherkunft voraus. Beim Kreuzimport bleiben die
absolute Gesetzestext-Schriftgröße und die plattformeigenen Einstellungen des
Zielgeräts erhalten. Importindizes für Bund, Baden-Württemberg und EU werden
nur in einer gültigen neueren Fassung übernommen. Die Suchangebote werden nach
der Übernahme neu geladen.

Nach der Auswahl zeigt das Vollbildoverlay **Dateien importieren** zunächst
den Fortschritt. Der laufende Import bleibt nach dem Schließen im App-Prozess
aktiv. **Dateien auswählen** und das Importkürzel öffnen seinen Fortschritt
erneut. Bei Abschluss im Hintergrund erscheint für einen reinen Erfolg ein
Banner. Befunde und Importkonflikte öffnen den Bericht, wenn keine andere
Ebene offen ist. Über einer anderen Ebene bietet ein Banner **Bericht anzeigen**
an. Eine verspätete Auswahl startet die Verarbeitung im Hintergrund, wenn
sich der Overlay-Stack seit der Anfrage geändert hat.

Die Importkonflikte erscheinen über dem Importbericht. Während eine konkrete
Entscheidung gespeichert wird, greifen alle Schließwege auf dieselbe Sperre
zu. Das Schließen des fertigen Berichts verwirft dessen offene Konflikte.
Gespeicherte Ergebnisse bleiben erhalten. Ein ersetztes aktives Gesetz wird
im bisherigen Lesekontext neu geladen. Der Datei-Import erzeugt keinen neuen
Verlaufseintrag.

**Exportieren** in den Gesetzesübersichtsaktionen verwendet dieselbe
Gesetzesdatei wie der Desktop. Beide mobilen Einstiege fragen nativ nach
**Speichern**, **Teilen** oder **Abbrechen**. Während des Exportvorgangs
bleibt die Ursprungsebene gesperrt. In **Import / Export** warten auch die
Dateiauswahl und ihr Tastenkürzel auf das Ende des Exports. Bestätigtes Speichern oder bestätigte
Übergabe schließt diese Ebene, sofern sie noch aktiv ist. Nach einem Export
aus dem Menü bleibt das Menü offen, nach Einzelgesetzexport die Gesetzesübersicht.
Abbruch und Fehler lassen die Auswahl bestehen. Fehler erscheinen in der
Ursprungsansicht, ein erfolgreicher Export erzeugt keinen Banner.

## Auswahl und Lesen

Android verwendet die System-Mehrfachauswahl des Storage Access Framework und
liest bestätigte `content:`-URIs über den Dokumentanbieter. iOS und iPadOS
verwenden den System-Dokumentdialog und lesen die ausgewählten URLs koordiniert
unter einem temporären Sicherheitszugriff. Die WebView erhält eine
Vorgangskennung und je Dokument den Namen und die gelesene Größe. Der
ursprüngliche Dokumentname dient dem Bericht. Die Arbeitsdateien erhalten
nummerierte Namen in einem privaten, zufällig benannten Arbeitsordner.

Beim Kopieren gelten 256 MiB je Dokument und 512 MiB für die gesamte Auswahl.
Die Streaming-Grenzen gelten auch ohne Größenangabe des Anbieters. Sie
erfassen bei ZIP-Dateien die Größe der ausgewählten Archivdatei. Bei einem
Abbruch, einer Überschreitung oder einem Lesefehler beim Kopieren steht die
Auswahl insgesamt nicht zur Verfügung und der Arbeitsordner wird verworfen.
Nach erfolgreicher Auswahl liest der Aufrufer die gemeldete Dateigröße in
Abschnitten von höchstens 256 KiB. Ein Fehler beim Lesen einer Arbeitsdatei
oder beim Öffnen eines ZIP-Archivs erscheint im Importbericht mit Herkunft.
Andere Dokumente werden weiter verarbeitet. Am Ende des Vorgangs wird die
gesamte Auswahl zur Bereinigung freigegeben. Scheitert diese Freigabe nach
der Verarbeitung, erscheint der Fehler neben den übernommenen Beständen im
Importbericht.

## Speichern und Teilen

Ein Export wird abschnittsweise als private Arbeitsdatei vorbereitet. Der
Adapter akzeptiert XML- und ZIP-Dateinamen ohne Pfadangaben, bis zu 256 KiB je
Schreibaufruf und maximal 256 MiB für eine vorbereitete Datei. Je eine Auswahl
und ein vorbereiteter Export können gehalten werden. Native Dateidialoge
laufen nacheinander. Arbeitsdateien des Adapters werden bei Freigabe,
Abbruch oder Fehler entfernt. Reste eines beendeten App-Prozesses werden
beim nächsten Dateivorgang aufgeräumt.

- **Speichern unter Android** öffnet den Dialog zum Erstellen eines Dokuments.
  Der Adapter meldet `gespeichert`, sobald Kopie und Schließen des
  Schreibstreams gelungen sind. Bei einem Schreibfehler versucht er, das neu
  angelegte Dokument zu entfernen. Bei Anbietern ohne Löschunterstützung kann
  dabei eine unvollständige Datei am gewählten Ziel zurückbleiben. Ein
  lokaler Schreibabschluss gibt keine Auskunft über eine spätere Cloud-Synchronisierung.
- **Speichern auf iOS und iPadOS** nutzt die Kopierfunktion des
  System-Dokumentdialogs. `gespeichert` entspricht seiner Rückmeldung für
  die exportierte Kopie.
- **Teilen unter Android** meldet `uebergeben`, sobald das System das
  Sharesheet für die konkrete Datei gestartet hat. Ein Abbruch danach ist
  über diesen Aufruf nicht beobachtbar. Wird die App vor dem Start in den
  Hintergrund versetzt, bricht der Aufruf ab. Für das Teilen erstellt der
  Adapter eine private Kopie und erteilt den lesenden Zugriff mit einer
  einzelnen Content-URI. Die Datei bleibt nach Start des Sharesheets
  verfügbar. Der laufende App-Prozess plant nach 24 Stunden den Entzug des
  Zugriffs und die Entfernung der Kopie ein. Beim Wechsel in den Vordergrund
  und bei weiteren Teilvorgängen bereinigt der Adapter überfällige Kopien.
  Ein Neustart vor Ablauf plant die verbleibende Frist nicht erneut ein.
- **Teilen auf iOS und iPadOS** hält die Arbeitsdatei bis zur
  Abschlussrückmeldung des Sharesheets. Der Adapter unterscheidet bestätigte
  Übergabe, Abbruch und Fehler. Auf dem iPad ist das Sharesheet am
  Hauptfenster verankert.

`uebergeben` bezieht sich auf das System. Der Status bestätigt keine
Zustellung an eine andere App oder Person.

## Geräteprüfung

Projektziele sind iOS und iPadOS ab 16.4 sowie Android ab API 24 bei
Compile-/Target-SDK 36. Die Implementierungsumgebung war Debian 12 auf ARM64.
Xcode und iOS-SDK sowie JDK, Android-SDK und ADB fehlten. Es stand kein
iPhone, iPad oder Android-Gerät zur Verfügung. Damit fehlen native
Build- und Gerätenachweise einschließlich konkreter Laufzeitversionen von
Betriebssystem, WebView und Build. Die native Nutzerabnahme steht aus.

Nach Einrichtung des Android-Builds prüfen die Gradle-Aufgaben
`testDebugUnitTest` und `connectedDebugAndroidTest` zusätzlich die
Streaming-Grenze ohne Anbieter-Größenangabe und die Begrenzung des
FileProviders auf seinen Freigabeordner.

Die Geräteprüfung kann im regulären Build oder mit dem Tauri-Entwicklungsserver
erfolgen. Für den Entwicklungsbuild im Projektstamm den Befehl für die
Zielplattform ausführen und das angeschlossene Gerät auswählen. Der Server
muss für das Testgerät erreichbar sein.

```sh
npm run tauri -- ios dev --host
npm run tauri -- android dev --host
```

Für den Exportversuch in der Gesetzesübersicht ein installiertes Gesetz wählen
und **Exportieren** antippen. Im Menü **Import / Export** einzeln die
Importindizes bzw. Einstellungen wählen und für ein ZIP mehrere befüllte
Kategorien auswählen. Jeweils **Speichern** und **Teilen** ausprobieren,
dann die erhaltenen Dateien mit denselben Desktop-Exporten vergleichen.
Exportzielwahl und nativen Speicherdialog abbrechen, Schreibzugriff bei einem
Dokumentanbieter verweigern und den Export wiederholen. Während des Exports
Zurück und Mehrfachauslösung prüfen. Mit der Hardwaretastatur den Exportabschnitt
öffnen und die Checkboxen mit Leertaste bedienen.

Für die Geräteprüfung der Dateiauswahl kann das BGB aus dem
Projektbestand in beiden Dateiformaten bereitgestellt werden. Das folgende
Beispiel erzeugt ein ZIP mit derselben XML-Datei in einem temporären Ordner.

```sh
python3 - <<'PY'
from pathlib import Path
from shutil import copyfile
from tempfile import mkdtemp
from zipfile import ZIP_DEFLATED, ZipFile

ziel = Path(mkdtemp(prefix="lexlata-dateiaustausch-"))
xml = ziel / "BGB_de-bund.xml"
copyfile("arbeitsdaten/grundbestand/BGB_de-bund.xml", xml)
with ZipFile(ziel / "Gesetze.zip", "w", ZIP_DEFLATED) as archiv:
    archiv.write(xml, arcname=xml.name)
print(ziel)
PY
```

Auf jedem Gerät OS-, WebView- und App-Build-Version festhalten. Auf dem iPad
beide Ausrichtungen erproben.

1. In **Menü → Import / Export → Dateien auswählen** die XML-Datei und das ZIP
   gemeinsam auswählen. Lokalen Speicher und einen Cloud-Dokumentanbieter
   erproben. Mit Hardwaretastatur dieselbe Auswahl über Cmd/Strg+Umschalt+I
   öffnen. Die Auswahl abbrechen und prüfen, dass kein Import startet.
2. Je eine gleichnamige Datei aus zwei Ordnern sowie ein beschädigtes ZIP und
   eine gültige XML-Datei auswählen. Im Bericht auf unterscheidbare Quellen
   und erhaltenen Teilfortschritt achten. Danach einen verweigerten
   Anbieter-Lesezugriff und ein Dokument über 256 MiB mit und ohne gemeldete
   Größe prüfen. Scheitert die Materialisierung, beginnt für die Auswahl kein
   Import.
3. Bei laufender Verarbeitung mit Zurück schließen und mit dem Importknopf
   oder Kürzel wieder öffnen. Es erscheint der Fortschritt des laufenden
   Imports. Beim Abschluss über einer anderen Ansicht bleibt diese offen.
   Bei Befunden führt **Bericht anzeigen** zum zugehörigen Ergebnis.
4. Eine abweichende Fassung des gerade in einer Zielnorm geöffneten Gesetzes
   einlesen. Über **Ersetzen** übernehmen. Während der Aktion Zurück-Pfeil,
   Esc und den nativen Zurück-Weg prüfen. Nach Abschluss muss der aktualisierte
   Text in derselben Norm sichtbar sein, und die bisherigen Verlaufspfeile
   müssen dieselben Ziele haben. Den Bericht mit weiteren offenen Konflikten
   schließen und prüfen, dass nur bestätigte Änderungen gespeichert wurden.
5. Die **Vollständige Sammlung** in beide Richtungen zwischen Desktop und
   Mobile austauschen. Eine nicht unterstützte Plattformdatei und
   Einstellungen ohne gültige Herkunft müssen als Befund erscheinen, während
   gültige Nachbardateien verarbeitet werden. Alle drei Importindizes auch
   einzeln und im ZIP prüfen. Neuere gültige Indizes müssen nach der Übernahme
   in der Öffnen-Suche erscheinen und einen Neustart überstehen. Ungültige,
   gleich alte und ältere Fassungen lassen den übernommenen Bestand bestehen.
6. Gelesene Bytes und gespeicherte Kopien mit den Originaldateien vergleichen.
   Speichern abbrechen und den Schreibzugriff bei einem Anbieter verweigern.
   Nach erfolgreichem Teilen in den Hintergrund wechseln und kontrollieren,
   dass die Empfänger-App die Datei noch öffnen kann. Vor der Übergabe den
   Vorgang unterbrechen und die Behandlung der vorübergehenden Datei prüfen.
