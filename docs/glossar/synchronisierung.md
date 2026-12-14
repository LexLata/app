# Glossar: Synchronisierung

- Synchronisierungsarchiv = ZIP-Datei (`lexlata-sync.zip`) mit den vollständigen Beständen der darin enthaltenen Datenarten einschließlich der Synchronisierungsmetadaten; Abgrenzung: Baseline- oder lokale Auftrags-ZIPs
- Datenart = getrennt zur Synchronisierung aktivierbare Kategorie von Nutzerdaten mit eigener Baseline. Derzeit: Markierungen, Favoriten, Lesezeichen, ausgewählte Gesetze und Gesetzeskurzbefehle
  - Aktivierte Datenart = Datenart, deren Synchronisierung auf dem betreffenden Gerät eingeschaltet ist
  - Initialisierte Datenart = Datenart, für die im hochgeladenen Synchronisierungsarchiv bereits ein Bestand angelegt wurde, auch wenn dieser leer ist
  - Abgeglichene Datenart = Datenart, für die auf dem betreffenden Gerät bereits mindestens ein erfolgreicher Abgleich stattgefunden hat
- Synchronisierungsvorgang = Vorgang, der lokalen Bestand, Cloud-Bestand und Baselines vergleicht und wenn nötig Änderungen in beide Richtungen überträgt
- Synchronisierungsauftrag = die für die sichere Fortsetzung oder Beendigung eines Synchronisierungsvorgangs dauerhaft gespeicherten Daten
- Synchronisierungskonflikt = konkurrierende Änderungen synchronisierter Nutzerdaten, die zugunsten einer Fassung aufgelöst werden; Abgrenzung: Markierungskonflikt, Duplikate
- Synchronisierungskonfliktsicherung = lokale XML-Datei mit den Verweismarkierungen und Kommentaren, die bei der Auflösung eines Synchronisierungskonflikts verworfen wurden

## Bestände

- Lokaler Bestand (L) = auf dem Gerät regulär gespeicherte Nutzerdaten
- Cloud-Bestand (C) = im hochgeladenen Synchronisierungsarchiv gespeicherte Nutzerdaten
- Baseline (B) = pro Gerät und Datenart gespeicherter zuletzt bestätigt abgeglichener Bestand, anhand dessen nachfolgende lokale und cloudseitige Änderungen erkannt werden
- Cloud-Cache = ersetzbare lokale Kopie des Synchronisierungsarchivs einer bestimmten Cloud-Revision zur Vermeidung wiederholter Downloads

## Kennungen

- Bestandskennung = UUID, die bei der Erstanlage eines Synchronisierungsarchivs vergeben wird und bei regulären Fortschreibungen erhalten bleibt; ändert sich nur bei bewusstem Neuaufbau
- Archivstandskennung = UUID einer von LexLata zum Upload erzeugten konkreten Archivfassung
- Archivstandsnummer = fortlaufende Nummer der Archivfassung innerhalb einer Bestandskennung
- Cloud-Revision = vom Anbieter vergebene Kennung eines Dateistands; LexLata schreibt nur, wenn sie seit dem letzten Lesen unverändert ist
