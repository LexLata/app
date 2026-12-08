# Banner

Diese Übersicht beschreibt Banner und ihre Regeln. Auf dem Desktop stehen
Banner oben rechts im Hauptfenster, ab zwei Bannern gibt es „Alle löschen“.
Auf Mobile zeigt der [Bannerhost](../../src/mobile/banner/MobileBannerHost.tsx)
dieselbe Bannerablage oberhalb des Overlay-Stacks. Die beiden Hosts verwenden
gemeinsame Bausteine für Inhalt, Gliederung, Aktionen und Zeitsteuerung.
Mobile Banner erscheinen direkt unter der oberen Safe Area über der aktiven
Ansicht und bleiben bei einem modalen Overlay bedienbar und fokussierbar. In
der Gesetzestextansicht liegen sie über der Textspalte. Die Seitenleiste bleibt
frei. In der Öffnen-Hauptansicht und bei Vollbildoverlays stehen sie über dem
Kopf der aktiven Ansicht. Der Stapel ist auf breiten Geräten höchstens 640
CSS-Pixel breit. Außerhalb der sichtbaren Bannerflächen bleibt die Ansicht
bedienbar, ohne dass sich ihr Layout verschiebt.

Wird in der mobilen Suche ein Importangebot gewählt, erscheint ab Importbeginn
ein Ladekreis in der gewählten Trefferzeile. Suche und Zielauswahl bleiben
bedienbar. Bei einem Tiefenlink zeigt Mobile den Importfortschritt im Banner.
Auch bei anderen Öffnungen ohne eigene Fortschrittsanzeige erscheint mobil
nach längerem Bestandszugriff oder ab Importbeginn ein Fortschrittsbanner.

Schließkreuz, Aufwärtswischen und „Alle löschen“ blenden ein
Fortschrittsbanner beim Öffnen aus.
Der Auftrag läuft weiter. Scheitert ein noch gültiger Auftrag, erscheint die
Fehlermeldung im offenen Banner oder in einem neuen Banner. Bei einem
wiederholbaren Fehler bietet sie „Erneut versuchen“ an.

## Regeln

- **Typ** (`info`, `warnung`, `fehler`) ist die Schwere; sie zeigt sich nur im farbigen linken Rand. Ein gegliedertes Banner hat den schwersten Typ seiner Meldungen.
- **Bannerart** bestimmt, was gemeinsam in einem Banner steht, wie lange es steht und ob es sich erweitert. Jede Aufrufstelle gibt eine Bannerart an; eine freie Dauer gibt es nicht.

| Bannerart              | Inhalt                                                                                                                   | Gemeinsam in einem Banner                                                         | Erweitert sich                                 | Dauer                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------ |
| `bedienhinweis`        | Aktion so nicht möglich, keine Daten betroffen; auch fehlgeschlagene Aktion, deren Ausbleiben sofort sichtbar ist        | nein; gleicher Text bei offenem Banner startet dessen Zeit neu                    | nein                                           | 5 s                            |
| `erfolg`               | Aktion bzw. Vorgang ohne Befund abgeschlossen                                                                            | nein                                                                              | nein                                           | 5 s                            |
| `vorgangsergebnis`     | Ergebnis eines Vorgangs (Öffnen-Overlay, Aktualisieren-Overlay, automatische Aktualisierung, Datei-Import, Hilfsfenster) | alle Meldungen dieses Vorgangs, gegliedert                                        | nein, ein Banner je Vorgang                    | bleibt (ohne Befund: `erfolg`) |
| `vorgangsfortschritt`  | laufender Vorgang (Importindex-Erstellung, Import beim Öffnen, App-Update (Angebot, Download, Neustart))                 | nur dieser Vorgang                                                                | Text wird fortgeschrieben                      | bleibt                         |
| `dateibefunde`         | Probleme mit lokalen Dateien (Nutzerdaten, Gesetzdateien)                                                                | alle Dateibefunde des Fensters, gegliedert; gleicher Befund (Grund, Datei) einmal | ja, solange offen                              | bleibt                         |
| `nichtGeladeneGesetze` | reparierbare Gesetzdateien mit „Alle aktualisieren“                                                                      | alle reparierbaren Gesetze; bekannte einmal                                       | ja, solange offen                              | bleibt                         |
| `markierungskonflikte` | Mobiler Konflikthinweis oder Rückkehrbanner                                                                              | ein Banner je Hauptansicht                                                        | Inhalt und Rückkehrkontext werden aktualisiert | bleibt                         |
| `systemfehler`         | Fehler mit fortbestehender, sonst unbemerkter Folge (Fensterzustand, Beobachtung, Speichern, Export u. ä.)               | einzeln                                                                           | nein                                           | bleibt                         |

- **Dauer:** nur 5 s oder bleibend. Ein Banner mit Knopf bleibt immer. Auf dem Desktop pausiert die Zeit beim Überfahren mit der Maus. Die Frist gehört zum Banner und läuft bei wechselnden Ansichten und nach erneutem Einhängen des Hosts mit der verbleibenden Zeit weiter.
- **Erweitern:** Solange ein Banner der Art `dateibefunde` bzw. `nichtGeladeneGesetze` offen ist, kommen neue Befunde des Fensters hinzu und werden neu gegliedert; ein gleicher Befund mit neuerem Wortlaut ersetzt den bisherigen. Gleich ist ein Befund mit gleichem Grund und gleicher Datei, ohne Datei einer mit gleichem Grund und gleichem Wortlaut. Die Erweiterung wird nicht eigens hervorgehoben. Nach dem Schließen beginnt der nächste Befund ein neues Banner.
- **Inhalt offener Banner:** Den Inhalt des offenen Banners je erweiternder Bannerart (Meldungen der Dateibefunde, Reparaturstand der nicht geladenen Gesetze) hält allein die Bannerablage ([bannerStore.ts](../../src/lib/banner/bannerStore.ts), `erzeugeErweiterbaresBanner`); mit dem Schließen des Banners (auch „Alle löschen“) wird er verworfen.
- **Keine Pfade, ein Sicherungssatz:** Weder Banner noch Importbericht noch geworfene Fehler nennen Sicherungspfade; die Pfade stehen nur in der Konsole. Je Datei bzw. Gruppe steht nur, was geschehen ist (z. B. „… wurde wegen Beschädigung gesichert.“). Gab es Sicherungen, steht genau einmal am Ende „Die Sicherung liegt im LexLata-Datenordner.“ bzw. „Die Sicherungen liegen im LexLata-Datenordner.“ – im Banner (bei Dateibefunden in der Kategorie „Dateien“), im Importbericht, im Banner nicht geladener Gesetze und in den Fehlerzeilen der Hilfsfenster.
- **Datenordner öffnen:** Ein Dateibefund-Banner mit mindestens einer Sicherung hat auf dem Desktop den Knopf „Datenordner öffnen“, mobil nicht. Bei genau einer Sicherung öffnet er den Ordner, in dem sie liegt, sonst den LexLata-Datenordner; eine Datei wird dabei nicht markiert. Geöffnet wird über den nativen Befehl `datenordner_oeffnen`: Er erhält nur einen Ordner relativ zum Datenordner und lehnt absolute Pfade, `..`, symbolische Links, Dateien und fehlende Ordner ab; die Oberfläche hat keine eigene Berechtigung zum Öffnen von Pfaden. Schlägt das Öffnen fehl, erscheint der Bedienhinweis „Der Datenordner konnte nicht geöffnet werden.“
- **Aktion:** Ein Banner kann einen Knopf haben („Alle aktualisieren“, „Bericht anzeigen“, „Datenordner öffnen“, „Abbrechen“, „Erneut versuchen“, „Herunterladen“, „Jetzt neu starten“, „Release-Seite öffnen“).
- **Rückkehrbanner:** Mobil ist „Zurück zu den Markierungskonflikten“ zugleich der sichtbare Text und die Aktion. Der Text darf bei wenig Platz umbrechen. Der zugehörige flüchtige Rückkehrkontext bleibt beim Weiterblättern und beim Wechsel in den Hintergrund verfügbar. Erfolgreiches Wiederöffnen, das Schließkreuz, zulässiges Aufwärtswischen und „Alle löschen“ entfernen Banner und Kontext. Beim Kaltstart entsteht der Kontext erst durch einen neuen bestätigten Konfliktsprung.
- **Konflikthinweis:** Ein neuer mobiler Konflikthinweis lautet „Neue Markierungskonflikte festgestellt“ und bietet **Öffnen** und ein Schließkreuz. Er nutzt denselben Bannerplatz wie die Rückkehrmöglichkeit. Treffen Hinweis und Rückkehr zusammen, bleibt der Hinweis sichtbar und **Öffnen** stellt den gespeicherten Stapel wieder her. Eine Inhaltsänderung behält die Banner-ID. Das Entfernen des Banners verwirft den gegebenenfalls daran gebundenen Rückkehrkontext.
- **Überlänge auf dem Desktop:** Der Inhalt eines Banners ist höchstens 60 % der Fensterhöhe hoch und scrollt darüber hinaus selbst. Schließen- und Aktionsknopf bleiben sichtbar. Der Bannerstapel reicht bis 16 px über die Fensterunterkante und scrollt, wenn die Banner zusammen höher sind.
- **Überlänge auf Mobile:** Der Stapel einschließlich Sammelkopf bleibt höchstens halb so hoch wie der sichtbare Bereich nach Abzug der Safe Areas. Überschreitet die natürliche Höhe der Banner diese Grenze, scrollen die Banner in einem gemeinsamen Bereich. Bei mehreren Bannern zeigt ein feststehender Kopf Anzahl und „Alle löschen“. Ein einzelner zu langer Banner scrollt ohne Sammelkopf. „Alle löschen“ entfernt die Banner ohne Bestätigung und führt keine Banneraktion aus.
- **Wischen auf Mobile:** Wenn alle Banner in den sichtbaren Bereich des Stapels passen, schließt ein eindeutiger Aufwärtszug das betroffene Banner. Während des Zugs pausiert seine verbleibende Zeit. Kurze und abgebrochene Züge federn zurück. Wenn der Stapel scrollt, bleibt Wischschließen auch an den Scrollgrenzen aus. Das Schließkreuz bleibt verfügbar. Die Animation beim Erscheinen und Rückfedern respektiert die Systemeinstellung für reduzierte Bewegung.
- **Fensterlokal:** Jedes Fenster hat seine eigenen Banner. Hilfsfenster übergeben ihre Hinweise an das Hauptfenster. Auf dem Desktop erhalten die Hauptfenster den Abschluss der automatischen Gesetzesaktualisierung. Jedes entscheidet anhand seiner sichtbaren Aktualisierungsansicht über die Anzeige in der Ansicht oder als Banner. Das App-Update-Banner erscheint in allen Hauptfenstern; Schließen blendet es in jeder Stufe (Angebot, Download, bereit, Fehler) in allen aus. Die nächste Updateprüfung zeigt es wieder, auch eine manuelle Prüfung während des Downloads. Der Abschluss oder Fehlschlag des Downloads zeigt es ebenfalls wieder. Fehler nennen nur einen verständlichen Grund; das technische Detail steht in der Konsole.

## Gliederung

Mehrere Meldungen eines Banners werden gegliedert. Dieselbe Darstellung verwendet der Importbericht des Datei-Imports.

- **Kategorie und Gruppe:** Meldungen werden nach Kategorie („Gesetze“, „Fehler“, „Dateien“; beim Banner nicht geladener Gesetze „Gesetze“ mit der Gruppe „Nicht geladen“) und innerhalb davon nach Grund bzw. Aktion gruppiert. Reihenfolge der Gruppen fest (Tabellen unten), Namen in Eingangsreihenfolge, gleiche Namen einmal.
- **Satz- oder Gliederungsform:** Bis zu 3 sichtbaren Einträgen (Importbericht: 5) erscheinen die Gruppen als Sätze, z. B. „AAG und BGB wurden wegen Beschädigung gesichert.“ Darüber erscheint die Gliederungsform mit Gruppenzeile „<Überschrift> (<Anzahl>):“ und allen Namen in einer eigenen Zeile darunter. Jeder Name und jeder Satz zählt als ein Eintrag.
- **Hinweis und Detail:** Übernommene Gesetze mit Besonderheit (z. B. Folgemeldung beim Import) stehen in ihrer Gruppe mit Hinweis in Klammern. Ein technisches Detail erscheint nur, wenn eine Gruppe genau einen Eintrag hat: in der Satzform in Klammern am Satzende, in der Gliederungsform nach Doppelpunkt hinter dem Namen.
- **Allgemeine Sätze:** Meldungen ohne zuordenbaren Grund oder Betroffenen erscheinen mit ihrem Text als eigener Satz vor den Kategorien; gleicher Wortlaut einmal. Eine einzelne solche Meldung erscheint als ihr vollständiger Satz ohne Gliederung.
- **Kategorienennung:** Die Kategorie wird nur genannt, wenn mehr als eine Kategorie vorkommt; allgemeine Sätze zählen dabei nicht als Kategorie. In der Satzform steht sie dann fett vor den Sätzen („**Fehler**: …“).
- **Einzug:** Eingerückt wird nur, wo Ebenen zu trennen sind; je Kategorie unabhängig:
  - eine Kategorie mit einer Gruppe: kein Einzug;
  - eine Kategorie mit mehreren Gruppen: Namen einfach eingerückt;
  - mehrere Kategorien, Kategorie mit genau einer Gruppe: „**Kategorie** – Gruppe (Anzahl):“ in einer Zeile, Namen einfach eingerückt;
  - mehrere Kategorien, Kategorie mit mehreren Gruppen: Kategorie fett in eigener Zeile, Gruppen einfach, Namen doppelt eingerückt.
  - Sätze einer Kategorie (z. B. der Hinweis auf die Sicherungen) stehen auf der Ebene ihrer Gruppen.
- **Farbe:** Der Text steht immer in normaler Textfarbe, auch bei Fehlern; Kategorien sind fett.

## Datei- und fehlerbezogene Banner

### Gesetzdateien und Nutzerdaten (Bannerart `dateibefunde` bzw. `nichtGeladeneGesetze`)

Gesetzdateien meldet der Abgleich des Suchverzeichnisses (`meldeGesetzLadeBefunde`, `bereiteSuchverzeichnisVor`), Nutzerdateien die Persistenz (`meldePersistenzBefund` → `meldeDateibefund`).

| Auslöser                                                                                                                                                                         | Inhalt (Gruppe bzw. sinngemäß)                                                                                                     | Bannerart              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Gesetzdateien beim Abgleich nicht ladbar, aus dem Internet wiederherstellbar                                                                                                     | Gruppe „Nicht geladen“ bzw. „Diese Gesetze konnten nicht geladen werden: …“ + „Alle aktualisieren“; danach Fehlschläge je Grund    | `nichtGeladeneGesetze` |
| Gesetzdatei beschädigt und gesichert, fehlend, leer, nicht lesbar, Sicherung fehlgeschlagen; Gesetzordner nicht lesbar                                                           | „Wegen Beschädigung gesichert“, „Wegen Beschädigung gesichert, aber nicht entfernt“, „Datei fehlt“, „Datei leer“, „Nicht lesbar“ … | `dateibefunde`         |
| Nutzerdatei (Markierungen, Lesezeichen, Favoriten, Gesetzeskurzbefehle, nichtamtliche Titel, Markierungskonflikte) nicht lesbar, beschädigt und gesichert, Sicherung gescheitert | wie oben, je Grund gruppiert                                                                                                       | `dateibefunde`         |
| Nutzerdatei mit abweichender Schemaversion vor einer Änderung gesichert                                                                                                          | „Wegen abweichender Schemaversion gesichert“                                                                                       | `dateibefunde`         |
| Ungültige Angaben entfernt bzw. nicht bereinigt; Datei nicht speicherbar                                                                                                         | „Ungültige Angaben entfernt“, „Konnte(n) nicht bereinigt werden“, „Konnte(n) nicht gespeichert werden“                             | `dateibefunde`         |
| Sonstige Persistenz- und Abgleichsmeldungen ohne Grund (z. B. Datei gesperrt, Einträge ohne Normgeber)                                                                           | Meldungstext als eigenes Banner                                                                                                    | `dateibefunde`         |
| Einstellungen aus Sicherung wiederhergestellt                                                                                                                                    | „Einstellungen aus der Sicherung wiederhergestellt.“                                                                               | `dateibefunde`         |
| Gelesene Datei mit abweichender Schemaversion (einmal je Start)                                                                                                                  | „Mindestens eine Datei hat eine andere LexLata-Schemaversion. Bitte prüfen Sie, ob eine Aktualisierung der App verfügbar ist.“     | `systemfehler`         |
| Nichtamtliche Titel eines Gesetzes nicht abgleichbar                                                                                                                             | „Die nichtamtlichen Titel für „X“ konnten nicht abgeglichen werden …“                                                              | `systemfehler`         |

Überschriften stehen bei einer Datei im Singular („Datei fehlt“, „Konnte nicht bereinigt werden“), bei mehreren im Plural („Dateien fehlen“, „Konnten nicht bereinigt werden“). Weitere Gruppen der Kategorie „Dateien“: „Abweichende Schemaversion“, „Sicherung fehlgeschlagen“. Gruppen der Kategorie „Fehler“ (Aktualisierung und Reparatur): „Keine Verbindung“, „Gerade anderweitig in Bearbeitung“, „Download fehlgeschlagen“, „Aktualisierung fehlgeschlagen“.

Meldet ein Vorgang (Öffnen, Aktualisieren, Hilfsfenster) eigene Dateibefunde vor seinem Abschluss, gehen sie in dessen `vorgangsergebnis` ein; spätere Dateibefunde und Lesebefunde beim Öffnen eines Hilfsfensters gehen in das Banner `dateibefunde`. Gesetz-Ladebefunde werden für Sammelbanner und Vorgangsergebnisse nach derselben Zuordnung (Grund, Dateiname, Detail, Sicherung) gemeldet. Eine wegen Beschädigung gesicherte Gesetzdatei verschwindet sofort aus der Gesetzesliste.

### Vorgänge: Öffnen, Aktualisieren, Datei-Import, Hilfsfenster

| Auslöser                                                                                                                              | Inhalt                                                                                                                                              | Bannerart                                         |
| ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Öffnen eines nicht vorhandenen Gesetzes                                                                                               | Bei Fortschrittsanzeige im Banner „X wird importiert …“, bei Fehler Text + ggf. „Erneut versuchen“                                                  | `vorgangsfortschritt`                             |
| Öffnen-Overlay: Gesetz importiert                                                                                                     | Gruppe „Importiert“ + Folgemeldungen, gegliedert                                                                                                    | `vorgangsergebnis` bzw. `erfolg`                  |
| Manueller Aktualisierungsabschluss bei geschlossener oder überdeckter Ansicht                                                         | Aktualisierungsergebnis oder Abbruch mit Prüf- und Änderungszahl, bei Befunden mit deren Gliederung                                                 | `vorgangsergebnis`, `erfolg` oder `bedienhinweis` |
| Automatische Aktualisierung                                                                                                           | Gruppe „Automatisch aktualisiert“ + Meldungen, gegliedert                                                                                           | `vorgangsergebnis` bzw. `erfolg`                  |
| Automatische Aktualisierung: Importindex nicht lesbar                                                                                 | „Automatische Aktualisierung nicht möglich …“                                                                                                       | `systemfehler`                                    |
| Importindex-Erstellung                                                                                                                | Fortschritt mit „Abbrechen“, danach Ergebnis                                                                                                        | `vorgangsfortschritt`                             |
| Importindex-Erstellung läuft schon                                                                                                    | „Dieser Vorgang läuft bereits im Hintergrund.“                                                                                                      | `bedienhinweis`                                   |
| App-Update gefunden (automatisch oder „Nach App-Updates suchen…“)                                                                     | „LexLata x.y.z ist verfügbar.“ + „Herunterladen“; bei Linux-Paketen `.deb`/`.rpm` stattdessen „Release-Seite öffnen“                                | `vorgangsfortschritt`                             |
| App-Update wird heruntergeladen                                                                                                       | „LexLata x.y.z wird heruntergeladen … n %“ (ohne bekannte Größe ohne Prozentangabe); der Text wird fortgeschrieben                                  | `vorgangsfortschritt`                             |
| App-Update heruntergeladen und geprüft                                                                                                | „LexLata x.y.z ist bereit. LexLata wird zum Installieren neu gestartet.“ + „Jetzt neu starten“                                                      | `vorgangsfortschritt`                             |
| App-Update: Download oder Installation fehlgeschlagen (Typ `fehler`)                                                                  | „Das Update auf LexLata x.y.z ist fehlgeschlagen[ (keine Verbindung)].“ + „Erneut versuchen“                                                        | `vorgangsfortschritt`                             |
| App-Update: heruntergeladenes Update nicht gültig signiert (Typ `fehler`)                                                             | „Das heruntergeladene Update ist nicht gültig signiert und wurde verworfen.“ + „Erneut versuchen“                                                   | `vorgangsfortschritt`                             |
| Updateprüfung über „Nach App-Updates suchen…“ ohne neue Version                                                                       | „LexLata ist auf dem neuesten Stand (x.y.z).“                                                                                                       | `erfolg`                                          |
| Datei-Import im Hintergrund, reiner Erfolg                                                                                            | Erfolgstext mit Anzahl                                                                                                                              | `erfolg`                                          |
| Datei-Import im Hintergrund, mit Befunden                                                                                             | „Datei-Import abgeschlossen[, n Fehler] – Bericht ansehen“ + „Bericht anzeigen“                                                                     | `vorgangsergebnis`                                |
| Späte Meldungen: nach Abschluss eines Vorgangs bzw. Schließen des Importberichts eintreffend (Folgeläufe, Neuladen der Gesetzesliste) | übrige späte Meldungen gegliedert in einem Banner, sobald alles abgeschlossen ist; ohne späte Meldung keines; Dateibefunde im Banner `dateibefunde` | `vorgangsergebnis`                                |
| Hilfsfenster (Kommentar, Verweismarkierung, Markierungskonflikte): Hinweise einer Aktion bzw. beim Schließen                          | alle Meldungen der Aktion, gegliedert                                                                                                               | `vorgangsergebnis` bzw. `erfolg`                  |
| Lesebefunde beim Öffnen eines Hilfsfensters                                                                                           | Dateibefunde im Banner `dateibefunde`, übrige Meldungen einer Öffnung gegliedert in einem Banner                                                    | `vorgangsergebnis`                                |

Manuelle Gesetzesaktualisierungen laufen im Hauptfenster weiter, wenn das Aktualisieren-Overlay geschlossen wird. Beim Wiederöffnen zeigt es laufende Aufträge und bestätigte Befunde. Beim Abschluss erscheinen die Ergebnisse in der sichtbaren Aktualisierungsansicht. Ein eigenes Info-Teiloverlay zählt zur Ansicht. Bei einer vollständig fremd überdeckten oder geschlossenen Aktualisierungsansicht erscheint das Abschlussbanner. Die native Ablehnung eines manuellen Starts wird mit einem Bedienhinweis oder bei einer technischen Störung mit einem Systemfehler gemeldet.

Die Desktop-Menüaktion **Geöffnetes Gesetz aktualisieren** startet denselben Einzelauftrag wie die Aktualisierungsansicht. Solange die Ansicht geschlossen oder verdeckt ist, meldet ein auftragsbezogenes Fortschrittsbanner die Prüfung des beim Auslösen geöffneten Gesetzes. Die sichtbare Ansicht zeigt stattdessen die laufende Zeile. Wird sie wieder verdeckt, kann das Banner erneut erscheinen. Manuelles Schließen der Fortschrittsanzeige lässt den Auftrag weiterlaufen und blendet seine Fortschrittsanzeige bis zum Abschluss aus.

Der Abschluss entfernt den Fortschritt dieses Auftrags. Die sichtbare Aktualisierungsansicht zeigt die Befunde, in der übrigen Hauptansicht erscheint ein Abschlussbanner. „BGB ist bereits auf dem neuesten verfügbaren Stand.“ und „BGB wurde aktualisiert.“ erscheinen ohne weitere Befunde als Erfolg für fünf Sekunden. Fehler und weitere Befunde erscheinen im Vorgangsergebnis. Abbruch, ein inzwischen fehlendes Gesetz und konkurrierende Aufträge erhalten die zugehörigen Hinweise.

Einzelbefunde des Datei-Imports stehen im Importbericht, nicht im Banner. Beim Ersetzen oder Zusammenführen sperrt nur das Speichern; die Zeile verschwindet danach sofort, Folgeläufe und das Neuladen der Gesetzesliste ergänzen den offenen Bericht später. Der Bericht lässt sich jederzeit schließen, außer während des Speicherns. Die Sammelstelle für späte Meldungen ist [spaeteMeldungenBanner.ts](../../src/lib/banner/spaeteMeldungenBanner.ts); sie dient dem Importbericht (`erzeugeSpaeteMeldungen`) und den Vorgängen Öffnen, Aktualisieren und automatische Aktualisierung (`erzeugeBannerMeldungsSammlung`). Sie beginnt erst mit dem tatsächlichen Schließen des Berichts, nicht mit einem bloß simulierten Abbau der Anzeige. In die Vorgangsergebnisse gehen Folgemeldungen einzelner Gesetze ein (EU-Fassung, nichtamtliche Titel nicht ergänzt, Abschluss fehlgeschlagen, Verweiserkennung eingeschränkt, Konfliktprüfung offen, Download- und Aktualisierungsfehler).

### Fenster und Systemzustand (`systemfehler`)

| Auslöser                                                                        | Inhalt                                                                                           |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Fenster nicht wiederherstellbar                                                 | „Die Fenster konnten nicht wiederhergestellt werden …“                                           |
| Beobachtung von Gesetzesänderungen nicht anmeldbar                              | „… Bitte öffnen Sie das Fenster erneut.“                                                         |
| Gesetz gelöscht, andere Fenster nicht benachrichtigt bzw. Kurzbefehl verblieben | „Das Gesetz wurde gelöscht. …“                                                                   |
| Markierung nicht speicherbar                                                    | Fehlertext                                                                                       |
| Lesezeichen/Favorit nicht speicher- oder löschbar                               | „Lesezeichen konnte nicht gespeichert werden.“, „Favorit konnte nicht gespeichert werden.“ u. a. |
| Export fehlgeschlagen                                                           | „Die Datei konnte nicht exportiert werden.“                                                      |

### Bedienung (`bedienhinweis`, 5 s)

| Auslöser                                                                            | Inhalt                                                                                   |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Zitat über mehrere Normen                                                           | „Ein Zitat kann nicht über mehrere Normen hinweg gebildet werden.“                       |
| Markierung über mehrere Normteile / gleiche Stelle / Ausgangsstelle nicht eindeutig | z. B. „Es kann nicht mehrere Markierungen an der gleichen Stelle geben.“                 |
| Markieren bei deaktivierten Markierungen                                            | „Markierungen sind deaktiviert …“                                                        |
| Lesezeichen/Favorit nicht möglich (z. B. Überschrift)                               | „Überschriften können nicht als Lesezeichen gespeichert werden.“                         |
| Gesetz löschen fehlgeschlagen                                                       | „Das Gesetz konnte nicht gelöscht werden.“                                               |
| Norm nicht gefunden                                                                 | „Norm nicht gefunden.“                                                                   |
| Tiefenlink ungültig                                                                 | „Der Link konnte nicht geöffnet werden …“                                                |
| Tiefenlinkziel nicht gefunden                                                       | „Das Linkziel konnte nicht geöffnet werden …“                                            |
| Updateprüfung über „Nach App-Updates suchen…“ fehlgeschlagen                        | „Die Suche nach Updates ist fehlgeschlagen[ (keine Verbindung)].“                        |
| „Nach App-Updates suchen…“ während laufender Prüfung                                | „Die Suche nach Updates läuft bereits.“                                                  |
| „Jetzt neu starten“ während laufender Beenden-Anfrage                               | „LexLata wartet bereits auf das Beenden. Bitte zuerst die offene Rückfrage beantworten.“ |
| Release-Seite nicht zu öffnen                                                       | „Die Release-Seite konnte nicht geöffnet werden.“                                        |
| Datenordner nicht zu öffnen                                                         | „Der Datenordner konnte nicht geöffnet werden.“                                          |

Nach erfolgreichem „Markierung rückgängig“ bzw. „Markierung wiederholen“ zeigen beide Apps fünf Sekunden lang „Markierungsänderung rückgängig gemacht“ bzw. „Markierungsänderung wiederholt“, mit Gesetzeskurztitel, wenn kein oder ein anderes Gesetz angezeigt wird (entschieden 07.12.2026, A4).

### Mobile App (`bedienhinweis`)

| Auslöser                                                                  | Inhalt                                        |
| ------------------------------------------------------------------------- | --------------------------------------------- |
| Gesetz nicht importiert / nicht mehr vorhanden / nicht verlässlich ladbar | „X ist noch nicht importiert …“ u. a.         |
| Norm nicht gefunden                                                       | „Norm nicht gefunden.“                        |
| Tiefenlink ungültig                                                       | „Der Link konnte nicht geöffnet werden …“     |
| Tiefenlinkziel nicht gefunden                                             | „Das Linkziel konnte nicht geöffnet werden …“ |
