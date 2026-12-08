# Mobile Oberfläche

Abweichungen vom Desktop mit Einordnung und Nutzerentscheidung fasst die [Funktionsunterschiedsliste](funktionsunterschiede.md) zusammen.

## Seitenleiste der Hauptansicht

Neben dem Gesetzestext stehen fünf Bedieninseln. Von oben nach unten enthalten sie Menü, die drei Sammlungen (Favoriten, Lesezeichen, Ausgewählte Gesetze), Ausklappen und Einklappen, Gesetz oder Norm öffnen sowie Zurück und Vorwärts. Menü, Öffnen und Sammlungen verwenden die bestehenden Overlays. Die Verlaufspfeile stehen in beiden Leistenpositionen mit **Zurück** (Pfeil nach links) oberhalb von **Vorwärts** (Pfeil nach rechts). Eine nicht verfügbare Richtung ist deaktiviert. Ein Antippen löst einen Befehl im [Verlauf](verlauf.md) aus. System-Zurück und Randwischgeste bedienen ausschließlich die Oberflächenebenen.

Die Einstellung **Seitenleistengröße** bietet Klein, Normal und Groß (36, 44 und 56 CSS-px). Normal ist der Standard. Die gemessene Höhe der Leiste bestimmt die tatsächliche Größe. Bei wenig Platz schrumpft die Buttonseite in ganzen CSS-px bis 36. Zwischen den Inseln bleiben 6 bis 20 CSS-px. Bei Mehrraum oberhalb dieses Bereichs ist der gesamte Block mittig angeordnet. Die Icons sind halb so groß wie die Buttonseite. Der allgemeine UI-Faktor skaliert gestalterische Rollen wie den Inselradius. Die gemessene Höhe, die Buttonseite und die Zwischenräume folgen ausschließlich der Leistenberechnung.

Mit **Seitenleiste links anzeigen** wechselt die Leiste nach dem Schließen der Einstellungen auf die linke Seite. Die Voreinstellung ist rechts. Der Gesetzestext bleibt eingehängt und kann durch eine geänderte Breite anders umbrechen. Beide Optionen werden lokal gespeichert. `lexlata.mobile.seitenleistenGroesse` enthält die Wunschgröße. Nur 36, 44 und 56 sind gültige Wunschgrößen. Ungültige und fehlende Werte ergeben Normal, ohne diesen Wert zu speichern. `lexlata.mobile.seitenleisteLinks` speichert die Seitenwahl.

## Gesetzestextdarstellung

**Schriftgröße** und **Randbreite** nutzen dieselben Einstellungen wie auf Desktop. Mobil sind 10 bis 24 CSS-px in Einerschritten wählbar, standardmäßig 13. Die Randbreiten Schmal, Normal und Breit entsprechen 8, 16 und 32 CSS-px. Normal ist die Voreinstellung. Schrift und Rand bleiben unabhängig von der Größe der Bedienelemente. Die drei mobilen Einstellungen für Leistenwunschgröße, Seitenleistenposition und Tastaturmodus werden bei gleichem Plattformtyp per Einstellungen-XML übertragen. Die Randbreitenstufe ist auf beiden Plattformarten übertragbar. Frühere mobile Schlüssel für Schrift, Rand und Tastatur werden nicht ausgewertet.

Der tatsächliche Gesetzestext verwendet auf beiden Plattformen alle gemeinsamen Textpräferenzen über dieselbe reine Ableitung ([gesetzTextDarstellung](../../src/lib/stil/gesetzTextDarstellung.ts), `gesetzestextDarstellung`): Schriftgröße, Schriftart, Zeilenabstand, neue Zeile je Satz, Blocksatz, Silbentrennung, Randstufe, lesbare Zeilenlänge mit Breitenstufe (500/600/750 CSS-px bei Schriftgröße 15, proportional zur Schriftgröße) und Kontextleistengröße (Faktoren 0,7/0,85/1). Plattformbezogen sind nur die Randstufen; Mobile hat keine eigenen Defaults für diese Optionen. Die Textspalte ist höchstens so breit wie der verfügbare Platz. Mobile liest die bestätigten Werte über denselben Hook wie Desktop ([useTextDarstellung](../../src/hooks/einstellungen/useTextDarstellung.ts)); Änderungen aus dem Einstellungsoverlay wirken daher erst nach dessen Abschluss, Import und gewöhnliche bestätigte Änderungen sofort. Darstellungsänderungen bauen die Textansicht nicht neu auf und erzeugen keinen Verlaufseintrag.

Das Farbschema wendet wie auf Desktop die Fensterinitialisierung in `main.tsx` an, einschließlich Systemwechsel und gleichfenstriger bestätigter Änderungen; native Fensteroperationen entfallen auf Mobile. App-Akzentfarbe, Gesetzestext-Akzentfarbe und Markierungsfarbe setzt die Mobile-Wurzel dauerhaft mit je einer Instanz als Datenattribut auf `<html>`.

## Klappstufen und Sammlungsstatus

**Ausklappen** und **Einklappen** verwenden dieselben Klappstufen wie die Desktop-Ansicht und führen die Leseposition mit. Die ausgegraute Richtung ist in der aktuellen Stufe nicht verfügbar. Im mobilen Gesetzestext bleiben Normzeiger und Klappen durch Antippen erhalten. Die Textzeilen haben keine zusätzlichen Klapppfeile.

Ein gefüllter Stern kennzeichnet die aktive speicherbare Norm als Favorit. Ein gefülltes Lesezeichensymbol kennzeichnet ihr Lesezeichen. Das gefüllte Buch zeigt an, dass das angezeigte Gesetz zu den Ausgewählten Gesetzen gehört. Jeder der drei Knöpfe öffnet seine Sammlung auch bei leerem Bestand. Einträge werden in der Sammlung hinzugefügt oder entfernt.

## Pfeiltasten

Die bedienbare Gesetzestextansicht verwendet die folgenden Belegungen. Die Kombinationen mit Cmd gelten auf iPhone und iPad, die mit Strg auf Android. In Eingabefeldern bleibt die native Pfeiltastenbedienung erhalten. Ein Overlay sperrt die Pfeiltastenbedienung des verdeckten Gesetzestextes. Ein Fortschrittsbanner lässt die sichtbare Ansicht bedienbar.

| Taste          | Aktion im Gesetzestext                                                        |
| -------------- | ----------------------------------------------------------------------------- |
| ↑ / ↓          | Ein Stück scrollen, ohne unmittelbar ein anderes Element zu aktivieren        |
| ←              | Zum Elternelement springen                                                    |
| →              | Überschrift oder Normtexte des Kapitels aufklappen                            |
| Umschalt+←     | Zum Elternelement springen und es einklappen                                  |
| Umschalt+→     | Die Überschrift oder nur den Text der aktiven Norm aufklappen                 |
| Alt+↑ / ↓      | Vorheriges oder nächstes Element aktivieren                                   |
| Alt+← / →      | Im Verlauf zurück oder vorwärts navigieren                                    |
| Cmd/Strg+↑ / ↓ | Zur vorherigen oder nächsten Überschrift nach den gemeinsamen Regeln springen |
| Cmd/Strg+← / → | Eine globale Klappstufe ein- oder ausklappen                                  |

## Scrollen und Safe Areas

Bei weniger als 348 CSS-px verfügbarer Innenhöhe scrollen alle fünf Inseln gemeinsam. Die Leiste beginnt beim ersten Überlauf am unteren Ende. Danach bleibt ihr Scrollbereich beim Overlay- und Gesetzeswechsel sowie beim Umstellen der Einstellungen erhalten. Bei einem kleineren Scrollweg begrenzt das Layout die Position auf den gültigen Bereich. Die Fokusrückgabe nach dem Schließen eines Overlays verschiebt den Leistenviewport nicht. Ein Neustart beginnt mit einer neuen Leiste. Der Gesetzestext besitzt seinen eigenen Scrollbereich.

Tableiste und mobile Seitenleiste zeigen bei weiterem Inhalt Kantenverläufe in ihrer jeweiligen Scrollachse. Beide verwenden eine Toleranz von 1 CSS-px für die Kanten und reagieren auf Scrollposition sowie Größen- und Inhaltsänderungen. Die Verläufe liegen über dem Scrollbereich und lassen Zeigerereignisse durch.

Die mobile Hauptansicht berücksichtigt die seitlichen Safe Areas. Die Gesetzestextansicht und die Leiste teilen sich einen Höhenbereich mit oberer und unterer Safe Area. Der Gesetzeskopf liegt in der Textspalte. Gemessen wird der Leistenviewport innerhalb der Außenabstände, sodass die Insets genau einmal berücksichtigt werden. Die linke Position der Seitenleiste beeinflusst die Randwischgeste der Overlays nicht.

## Öffnen

Die Öffnen-Hauptansicht und das Öffnen-Vollbildoverlay haben dieselbe Suche. Der feste Kopf enthält das Feld **Gesetz oder Norm eingeben …** mit Löschknopf bei vorhandener Eingabe und das Menü rechts. Nur im Vollbildoverlay steht links ein Zurück-Pfeil. Die Ansicht ist für Hilfstechniken als **Gesetz oder Norm öffnen** benannt.

Das Suchfeld erhält beim Öffnen und bei der Rückkehr aus dem Menü den Fokus. Sobald der Nutzer die Trefferliste scrollt, wird die eingeblendete Tastatur ausgeblendet. Bloßes Antippen der Liste, die Randwischgeste zum Schließen und automatisches Scrollen zur markierten Zeile lassen den Tastaturzustand bestehen. Ein Antippen des Suchfelds blendet die gewählte Tastatur wieder ein. Suchtext und Treffer bleiben erhalten. Nur die aktive Suchebene nimmt Such- und Auswahlbefehle an.

### Geräteklasse, Rotation und Tastaturstandard

Die mobile App-Hülle fragt die native Geräteklasse beim Start einmal ab. Ohne gültige gespeicherte Wahl gilt auf Handys **LexLata-Tastatur für Normeingaben**. Tablets und unbekannte Geräteklassen verwenden standardmäßig die **Systemtastatur**. Das Dropdown **Tastatur** speichert unter `lexlata.mobile.tastaturModus` erst bei einer ausdrücklichen Auswahl eines vom Gerätestandard abweichenden Modus einen Wert, übernommen beim Schließen der Einstellungen; die Wahl des Standards entfernt ihn. Der Standard wird bei jedem Start neu ermittelt. Die tatsächliche Fenstergröße bleibt für das responsive Layout maßgeblich.

- **Systemtastatur** gilt für alle Eingaben.
- **LexLata-Tastatur für Normeingaben** gilt für Öffnen und Verweise.
- **LexLata-Tastatur** gilt zusätzlich für Kommentare und Volltextsuche. Sonstige Felder verwenden die Systemtastatur.

Öffnen und Volltextsuche teilen den einzeiligen Eingabeweg der LexLata-Tastatur mit eigener Anzeige und horizontaler Nachführung des Cursors. Kommentar und Verweis verwenden editierbare Textfelder, bei denen der Browser Zeilenumbrüche, Auswahl und Cursor verwaltet. Die LexLata-Tastatur setzt dort `inputmode="none"` und ersetzt die markierte Auswahl oder bearbeitet Text an Graphemgrenzen. Die Tastaturgeometrie richtet sich nach der verfügbaren Breite und bleibt von der Größe der Bedienelemente unabhängig. Die Unterdrückung der Systemtastatur in mehrzeiligen Feldern, das Zusammenspiel mit den nativen Auswahlgriffen, Zwischenablage, IME und Hardwaretastaturen sowie die Sichtbarkeit des Cursors bei langen Eingaben bleiben auf Geräten in Phase 7 zu prüfen.

- **iOS und iPadOS.** UIKit unterscheidet mit `UIDevice.userInterfaceIdiom` zwischen iPhone und iPad. Das Info.plist erlaubt auf dem iPhone Hochformat und auf dem iPad Hoch- und Querformat. Ein schmales iPad-Fenster behält die Tablet-Klasse. [UIKit-Geräteklasse](https://developer.apple.com/documentation/UIKit/UIDevice/userInterfaceIdiom) · [Info.plist-Ausrichtung](https://developer.apple.com/documentation/BundleResources/Information-Property-List/UISupportedInterfaceOrientations)
- **Android.** Ab API 30 liefert Android die maximale Fensterfläche auf dem Display. Die Fläche bleibt auch bei einem schmalen Fenster im gewöhnlichen Mehrfensterbetrieb maßgeblich. Ab API 34 liefert diese Abfrage auch die Dichte. Auf älteren Android-Versionen liefert `Display.getRealMetrics` die Dichte und bis API 29 auch die Maße. Ab 600 dp an der kürzeren Seite gilt das Display als Tablet. Dieselbe einmal pro Activity ermittelte Klasse steuert Rotation und Tastaturstandard. Unterhalb der Grenze fordert die App Hochformat an. Ab der Grenze fordert sie die Freigabe der Ausrichtungen an. [Maximale Fensterfläche](<https://developer.android.com/reference/android/view/WindowManager#getMaximumWindowMetrics()>) · [Displaymaße](<https://developer.android.com/reference/android/view/Display#getRealMetrics(android.util.DisplayMetrics)>)
- **Systemgrenzen.** Android 16 kann bei einem Ziel-SDK von 36 Ausrichtungsvorgaben auf großen Displays übergehen. Auch Mehrfenstermodi und Herstelleranpassungen können die tatsächliche Ausrichtung bestimmen. Bei Foldables, externen oder systemseitig geteilten Displays ist die beim Start der Activity gemeldete Displayfläche maßgeblich. Verschiedene Displays desselben Geräts können bei einem neuen Start unterschiedlich eingestuft werden. Die Einstufung der laufenden App-Hülle bleibt bestehen. [Ausrichtungsregeln von Android 16](https://developer.android.com/about/versions/16/behavior-changes-16#ignore-orientation)

## Menü und Einstellungen

Das Menü öffnet sich als Vollbildoverlay über dem Gesetzestext, der Öffnen-Hauptansicht oder dem Öffnen-Vollbildoverlay. In beiden Öffnen-Ansichten befindet sich die Menüschaltfläche oben rechts. Die Menüzeilen scrollen im Vollbildrahmen und sind auf maximal 640 CSS-px Breite zentriert.

Die Gruppen enthalten **Gesetzesübersicht** und **Volltextsuche**, **Gesetze aktualisieren**, **Import / Export** und **Markierungskonflikte** sowie **Einstellungen**, **Tastenkürzel**, **Datenschutz** und **Über LexLata**.

Die verfügbaren Ansichten öffnen sich jeweils als Vollbildoverlay über dem Menü. Die darunterliegenden Ebenen bleiben eingehängt und währenddessen gesperrt. Die LexLata-Tastatur erscheint ausschließlich in der aktiven Such- oder Formularebene. Der Zurück-Pfeil, Esc, Android-System-Zurück und die linke Randwischgeste auf iPhone und iPad schließen jeweils die oberste Ebene. Die Rückkehr aus einer dieser Ansichten stellt den vorherigen Fokus im Menü wieder her. Nach der Rückkehr zur Öffnen-Ansicht bleiben Suchtext und Treffer erhalten und die Suche erhält wie beim Öffnen den Fokus. Ein bestätigter Zielwechsel, etwa durch einen Tiefenlink, schließt den gesamten Stapel.

### Einstellungen

Die Einstellungen öffnen sich über das Menü oder Cmd+, (iPhone, iPad) bzw. Strg+, (Android) als ein Vollbildoverlay mit festem Kopf „Einstellungen“ und einem Scrollbereich ohne Kategorienavigation. Das Kürzel gilt in der unüberdeckten Hauptansicht sowie über „Gesetz oder Norm öffnen“ und dem Menü, nicht bei fokussierter Eingabe, gesperrter Ebene oder bereits offenen Einstellungen. Die Kategorie **Allgemein** ist der gemeinsame Inhalt des Desktop-Einstellungsfensters ([einstellungsinhalte](../../src/components/einstellungsinhalte/einstellungsinhalte.index.ts)) mit **Farbschema** (Wie System, Hell, Dunkel), **App-Akzentfarbe** und **Größe der Bedienelemente**; die Suche nach App-Updates gibt es nur am Desktop. Die Kategorie **Gesetzestext** ist ebenfalls der gemeinsame Abschnitt des Desktop-Einstellungsfensters mit allen Textoptionen (Schriftgröße, Schriftart, Zeilenabstand, neue Zeile je Satz, Blocksatz, Silbentrennung, Randbreite, lesbare Zeilenlänge mit Breitenwahl, Kontextleistengröße, Akzentfarbe für Gesetze); plattformbezogen sind nur Schriftgrößenbereich und Randstufen. Schriftgrößen werden auf beiden Plattformen ohne Einheit angezeigt, intern bleiben es CSS-px. Nur auf Mobile steht direkt unter der Überschrift **Gesetzestext** eine Live-Vorschau mit der fiktiven Norm „§ 1 Allgemeine Vorschriften“ (zwei Sätze). Sie verwendet den tatsächlichen Normrenderer der Gesetzestextansicht ([NormVorschau](../../src/components/gesetzestextansicht/baum/normVorschau.tsx), Textspaltengeometrie mit Rändern und Zeilenlängendeckel gemeinsam mit der Ansicht) und die bearbeiteten Werte einschließlich eines vorgemerkten Zurücksetzens; der Aktivzeiger zeigt die Gesetzestext-Akzentfarbe rein visuell. Die Vorschau scrollt mit, ist nicht bedienbar und berührt weder Nutzerdaten noch Verlauf. Sie nutzt die volle Breite der Einstellungen, begrenzt nur durch die eingestellte Randbreite und die lesbare Zeilenlänge; Seitenleistengröße und -position wirken sich nicht aus. Die Kategorie **Werkzeuge** ist der gemeinsame Abschnitt des Desktop-Einstellungsfensters mit automatischer Gesetzesaktualisierung, Markierungen samt Markierungsfarbe, Seitenleiste und Kopieren von Zitaten. Statt der Desktop-Untergruppe Seitenleisten (Schriftgröße, Tastenkürzel, Leistentausch) zeigt Mobile die Untergruppe **Seitenleiste** mit Größe Klein/Normal/Groß und **Seitenleiste links anzeigen**. Die Kategorie **Erweitert** ist der gemeinsame Abschnitt mit **Beim Import taggen**, EU-Fassung bei Import und Aktualisierung, Durchführungsrechtsakten und **Alle Einstellungen zurücksetzen**; die Desktop-Optionen Minimalistischer Modus, plattformfremde UI und Fenstertitelleiste fehlen auf Mobile, dafür steht dort vor dem Zurücksetzen die Tastatureinstellung (ohne ausdrückliche Wahl gilt der Geräte-Standard). Das Zurücksetzen fragt nativ mit derselben Rückfrage wie am Desktop nach; ein Dialogfehler gilt als Abbruch, und solange die Rückfrage offen ist oder das Zurücksetzen läuft, zeigt der Knopf „Wird zurückgesetzt …“ und ist gesperrt. Nach der Bestätigung zeigen die Controls sofort die Standards der Plattform; der bestätigte Bestand und das Backup bleiben bis zum Schließen unverändert. Danach vorgenommene Änderungen werden gegenüber den Standards vorgemerkt. Beim Schließen läuft der gemeinsame Reset einmal unter derselben Dateisperre zusammen mit diesen Folgeänderungen; Beobachter erfahren nur den Endstand; währenddessen sind die Controls nicht bedienbar.

Nach dem Schließen der Einstellungen gilt die Markierungsfarbe für alle Markierungsarten, **Markierungen deaktivieren** blendet Markierungen und Auswahlleiste aus, und **Zitat kopieren** liest die Zitatoptionen beim Kopieren.

Alle Controls der mobilen Einstellungen bearbeiten zunächst nur einen flüchtigen Zustand der Einstellungsebene: den gemeinsamen Bearbeitungszustand beider Apps mit Übernahme beim Schließen ([useEinstellungsbearbeitung](../../src/hooks/einstellungen/useEinstellungsbearbeitung.ts)); das Desktop-Einstellungsfenster nutzt ihn mit sofortiger Übernahme. Er übernimmt beim Öffnen einmal die bestätigten Werte und merkt nur Abweichungen vor; die Rückkehr zum Ausgangswert hebt eine Vormerkung auf. Innerhalb des Overlays wirken die Werte sofort, die Größe der Bedienelemente einschließlich Kopf und Rahmen über dieselbe Ableitung wie die App. Farbschema, App-Akzentfarbe, Gesetzestext-Akzentfarbe und Markierungsfarbe gelten im Overlay über einen lokalen Farbbereich ([LokalerFarbbereich](../../src/mobile/components/LokalerFarbbereich.tsx)): Er trägt die Datenattribute selbst, und [design-tokens.css](../../src/design-tokens.css) knüpft alle Farbdefinitionen an `[data-farbbereich]`; `<html>` ist der äußere Farbbereich; globale Attribute bleiben unverändert, Systemwechsel werden im Modus System nachgeführt. Gesetzestext, Seitenleiste, Tastatur, andere Overlays und Hintergrundvorgänge verwenden bis zum Schließen die bestätigten Werte. Während der Bedienung entstehen weder Speicher- noch Backup-Aufträge. Bestätigte Änderungen von außen führen unangetastete Werte nach; selbst geänderte Werte bleiben vorgemerkt.

Jeder freigegebene Schließweg (Zurück-Pfeil, Esc, System-Zurück, Randwischgeste, bestätigter Zielwechsel) übernimmt die Vormerkungen über den Abschluss im Schließvertrag (`abschliessen`) einmal gebündelt. Die Overlay-Steuerung ruft ihn erst nach Freigabe aller betroffenen Ebenen und vor Zielwechsel und Entfernen auf. Beobachter in diesem und anderen Fenstern sowie das Backup erfahren nur den Endstand. Unverändertes Schließen schreibt nichts. Scheitert die Speicherung, bleibt das Overlay mit Eingaben und lesbarer Meldung offen; bereits übernommene Werte gelten als bestätigt. Überdeckung, abgebrochene Geste, abgelehnte Schließung, Hintergrundwechsel und Aushängen ohne Schließen speichern nicht; es gibt keinen dauerhaften Entwurf.

## Markierungskonflikte

Der Menüeintrag **Markierungskonflikte** ist immer verfügbar. Ab einem
Konflikt zeigt er die Zahl der Konfliktzeilen aus demselben gespeicherten
Prüfstand wie die Übersicht. Das Vollbildoverlay hat einen feststehenden
Kopf und eine nach Gesetzen gruppierte, aufklappbare Liste.

Das Antippen eines Befunds öffnet **Aktionen für den ausgewählten Konflikt**.
Die vollständige Erklärung erscheint dort nach der gezielten Detailprüfung.
Die Drei-Punkte-Schaltfläche im Kopf öffnet **Aktionen für mehrere Konflikte**.
Beide Teiloverlays verwenden denselben mobilen Rahmen und dieselben
Schließwege wie die übrigen Teiloverlays. Die Übersicht bleibt darunter
eingehängt. Ein zwischenzeitlich entfallener Befund führt zur nächsten
Konfliktzeile derselben Markierung nach der Desktop-Reihenfolge. Gibt es
keine solche Zeile mehr, schließt das Detail-Teiloverlay. Das Antippen
öffnet keine Ausgangs- oder Zielstelle.

Die Teiloverlays verwenden dieselben Konfliktaktionen und Bestätigungsregeln
wie das Desktop-Konfliktfenster. Solange eine Konfliktaktion läuft, sind die
Schließwege des Teiloverlays gesperrt. Die Sammelansicht bleibt nach dem
Abschluss geöffnet und zeigt die Rückmeldung auch bei leerem Konfliktbestand.
Das Fragezeichen neben **Mit aktuellen Normen verknüpfen** blendet die
Erklärung ein und aus. Die Rückmeldung zur Sammelverknüpfung kann weiterhin
eine Erklärung anbieten, wenn die Aktion inzwischen entfallen ist. Bei offenem
Prüfabschluss bleibt die Vollprüfung über **Alle Markierungen neu prüfen**
verfügbar.

**Verweis bearbeiten** öffnet das gemeinsame Verweisformular als
Vollbildoverlay über dem Konfliktdetail. Es verwendet den ursprünglichen
Markierungseintrag und dieselben Eingabe-, Import-, Speicher- und
Schließregeln wie das Formular aus dem Gesetzestext. Bestätigte Änderungen
gelangen genau einmal in die gemeinsame Markierungshistorie. Nach Abschluss
aktualisiert die Konfliktverwaltung die Auswahl anhand des neuen Prüfstands.
Direkte Konfliktaktionen erzeugen keine Historieneinträge.

Im Konfliktdetail erscheint **Ausgangsstelle öffnen**, wenn das installierte
Gesetz die Norm oder Überschrift eindeutig enthält. Das gilt auch bei
einem inzwischen unpassenden Bezugstext. **Zielnorm öffnen** erscheint bei
einer einzelnen, veränderten Zielnorm mit passendem Angebot. Die Auswahl der
Konfliktzeile öffnet nur das Detail. Erst das Antippen eines nachgeprüften
Öffnungsangebots springt zur konkreten Stelle und schließt bei Erfolg den
Overlay-Stack. Der Sprung folgt den gewöhnlichen [Verlaufsregeln](verlauf.md).
Scheitert die Öffnung, bleibt der Lesekontext erhalten und die Öffnungssteuerung
meldet den Fehler.

Nach Speicher- und Prüfruhe kündigt der Banner **Neue Markierungskonflikte
festgestellt** neue Befunde an. Ist die Konfliktverwaltung im Overlay-Stack,
aktualisiert sie ihren Bestand direkt. **Öffnen** legt die Übersicht auf
den vorhandenen Stack. Beim Schließen der Übersicht bleibt die darunterliegende
Ansicht mit ihrer Eingabe und Scrollposition erhalten. Enthält der Banner einen
Rückkehrkontext, stellt **Öffnen** den gespeicherten Stack nach den
Schließverträgen wieder her. Der Menüeintrag nutzt denselben Rückkehrweg.

Nach dem bestätigten Sprung stellt **Zurück zu den Markierungskonflikten**
den ursprünglichen Overlay-Stack wieder her. Der Menüeintrag
**Markierungskonflikte** löst dieselbe Rückkehr aus, solange der Banner
sichtbar ist. Gespeichert sind die Auswahlidentität, aufgeklappte Gruppen
und die Oberflächenzustände der ursprünglichen Ebenen, bei einer
Öffnen-Ansicht auch die Eingabe, eine noch sichtbare Meldung eines
Öffnen-Links und dessen Suche ohne aktives Gesetz. Die Rückkehr lädt
den aktuellen Prüfstand, prüft die gewählte Markierung gezielt und öffnet
das Detail nur bei einem weiterhin passenden Konflikt. Die Hauptansicht
bleibt an der zuletzt gelesenen Stelle. Ein fremder Stack wird erst nach
Freigabe seiner Schließverträge und erfolgreicher Vorbereitung in einem
Übergang ersetzt. Bei verweigertem Schließen oder fehlgeschlagener
Vorbereitung bleiben Bannerrückkehr und Stack verfügbar.

## Datei-Import

**Dateien auswählen** im Overlay **Import / Export** und Cmd/Strg+Umschalt+I
öffnen die native Mehrfachauswahl.
Das Vollbildoverlay **Dateien importieren** zeigt Fortschritt, Importkonflikte
und den gemeinsamen Importbericht. Ein laufender Import kann geschlossen
und erneut angezeigt werden. Die Schließsperre einer konkreten Konfliktaktion
gilt für alle Schließwege. Der [mobile Dateiaustausch](mobiler-dateiaustausch.md)
beschreibt Abschluss, Geräteprüfung und die gemeinsamen Austauschbestände.

## Gesetzesübersicht

Der Menüeintrag **Gesetzesübersicht** öffnet das Vollbildoverlay **Gesetze verwalten**. Cmd/Strg+Umschalt+O öffnet es aus der Hauptansicht, dem Öffnen-Vollbildoverlay oder dem Menü. Die Übersicht verwendet wie auf dem Desktop die lesbaren Einträge des Suchverzeichnisses und sortiert nach Kurztitel und bei gleichem Kurztitel nach Normgeber. Die Suche findet Teile von Kurz- und Langtiteln unabhängig von Groß- und Kleinschreibung. Beide Plattformen zeigen unter dem Suchfeld die Anzahl der Gesetze und bei einem Suchfilter die Trefferzahl im Verhältnis zum Gesamtbestand. Haben mehrere Gesetze denselben Kurztitel, steht in beiden Apps der Normgeber in Klammern dahinter (unterscheidbarer Kurztitel wie bei den Lesezeichen). Suchtext, Auswahl, Treffer und Texte hält für beide Apps [useGesetzesuebersicht](../../src/hooks/useGesetzesuebersicht.ts). Fällt das markierte Gesetz aus dem Bestand, verfällt die Markierung; kehrt es zurück, bleibt es bis zur nächsten Wahl unmarkiert.

Kopf, Suchfeld und Anzahl bleiben beim Scrollen der Liste sichtbar. Das Suchfeld erhält den Fokus erst beim Antippen und nutzt die Systemtastatur. Nutzerinitiierter Listenscroll blendet die Tastatur aus, der Suchtext bleibt erhalten. Die zweizeilige Liste zeigt Kurz- und Langtitel. Ein Antippen öffnet das Gesetz nach den gemeinsamen Startelementregeln. Erst die bestätigte Zielnavigation schließt den Stapel. Auf und Ab markieren sichtbare Einträge, Enter öffnet den markierten Eintrag. Ein fokussiertes Suchfeld behält die Tasten für native Textbearbeitung. Die Übersicht bietet keine Löschkürzel.

Die Drei-Punkte-Schaltfläche öffnet die modalen **Gesetzesübersichtsaktionen** mit dem Kurztitel im Kopf. **Exportieren** öffnet die Zielwahl für die Gesetzesdatei. **Löschen** startet ohne Bestätigungsdialog. Während eines Löschvorgangs sind Exportieren und Löschen gesperrt; ein weiteres Antippen bleibt wirkungslos ([useGesetzLoeschung](../../src/hooks/useGesetzLoeschung.ts), auf dem Desktop ebenso für alle Aktionen der Übersicht). Beim Schließen bleiben Suchtext und Listenposition erhalten und der Fokus kehrt zur Drei-Punkte-Schaltfläche zurück.

Die Gesetzesübersichtsaktionen schließen nach bestätigter Dateilöschung. Die Gesetzesübersicht hält ihre Sucheingabe und Scrollposition soweit die neue Listengröße es zulässt. Ist das aktive Gesetz betroffen, erscheint unter dem verbleibenden Overlay-Stack die Öffnen-Hauptansicht. Die Löschung erzeugt keinen Erfolgsbanner. Bei fehlgeschlagener Dateilöschung bleibt die Ausgangsansicht erhalten. Fehler nach bestätigter Löschung werden gesondert angezeigt.

## Volltextsuche

Die Volltextsuche öffnet sich aus dem Menü als Vollbild mit regulärem Titel und Zurück-Pfeil. Mit einem geöffneten Gesetz startet sie in diesem Gesetz. Die Modusleiste unter dem Suchfeld wechselt zwischen **Norm öffnen** und **Volltextsuche**; mit geöffnetem Gesetz wechselt die Bereichsaktion **Alle Gesetze** bzw. **Nur ‹Kurztitel›** den Suchbereich. Beide Wechsel behalten den Suchtext, siehe [Öffnen und Volltextsuche](oeffnen.md#wechsel-zur-volltextsuche). Ohne geöffnetes Gesetz durchsucht die Ansicht den gesamten installierten Bestand.

Das Suchfeld erhält den Fokus und verwendet die Tastatur gemäß der Einstellung. Suchfeld und Modusleiste bleiben beim Scrollen der Treffer stehen. Ein nutzerinitiierter Listenscroll blendet die Tastatur aus, erneutes Antippen des Suchfelds blendet sie wieder ein. Cmd/Strg+F wählt den Standardsuchbereich, Cmd/Strg+Umschalt+F den gesamten Bestand. Auf und Ab markieren sichtbare Treffer, Enter öffnet den gewählten oder den ersten Treffer der aktiven Suche; die Bedienung teilt sie mit der [Öffnen-Ansicht](oeffnen.md#mobile).

Die Suche zeigt Normbezeichnung samt Gesetzeskurztitel, Normtitel (nichtamtliche in eckigen Klammern) und bis zu drei Zeilen mit markierten Fundstellen. Die Liste zeigt bis zu 200 Treffer und weist auf weitere Treffer hin. Aufbau und Pflege des Textindex für den Gesamtmodus regelt [Abgeleitete Daten](abgeleitete-daten.md#volltextsuche).

Ein Treffer öffnet genau die gefundene Norm im installierten Gesetz ([Vertrag](oeffnen.md#gemeinsame-öffnungssteuerung)) und trägt den bestätigten Sprung nach den gemeinsamen Verlaufsregeln ein. Der erfolgreiche Wechsel schließt alle Overlays. Bei Fehler bleibt die Suche mit Eingabe und Suchbereich offen. Ein Wechsel des Suchbereichs verwirft eine noch laufende Trefferöffnung. Zurück führt zur vorherigen Ebene. Ein neuer Aufruf startet mit leerem Suchfeld.

## Textauswahl und Auswahlleiste

Die native Textauswahl mit Auswahlgriffen und Systemmenü bleibt erhalten. Liegt eine Auswahl im Gesetzestext, erscheint zusätzlich die Auswahlleiste. Sie schwebt nicht modal unten mittig in der Textspalte, direkt oberhalb der unteren Safe Area, und verschiebt den Text nicht. Ihre Breite richtet sich nach dem Inhalt. Die Buttons sind quadratisch in regulärer Bediengröße (44/44/51 CSS-px) und schrumpfen bei Enge bis 36 CSS-px; reicht auch das nicht, scrollt die Leiste horizontal mit Kantenverläufen. Symbole, Reihenfolge, Zustände und Rückmeldungen entsprechen dem Desktop. Die Leiste bietet Unterstreichen, Hervorheben, Verweis, Kommentar, bei vorhandener Überlappung Entfernen und **Zitat kopieren**. Unter den beim [Verweisformular](#verweisformular) beschriebenen Voraussetzungen erscheint statt der Anlage der Stift zum Bearbeiten. Nach erfolgreichem Kopieren steht 1,2 s „Zitat kopiert“ in der Leiste, ohne dass sie ihre Größe ändert. Normales natives Kopieren bleibt davon unabhängig.

Die Leiste folgt jeder Änderung der nativen Auswahl, auch durch die Griffe. Scrollen erhält sie, solange ein Teil der Auswahl im Textviewport sichtbar ist. Liegt die Auswahl vollständig außerhalb, endet die Leiste und kehrt beim Zurückscrollen nicht zurück. Sie endet außerdem bei aufgehobener Auswahl, beim Antippen außerhalb von Text und Leiste (etwa der Seitenleiste), bei Overlays, beim Gesetzeswechsel und wenn **Markierungen deaktivieren** eingeschaltet ist. Esc und Android-System-Zurück (nach Tastatur und Systemdialogen) beenden die Leiste samt nativer Auswahl, ohne zu navigieren.

## Markierungen

Die Textansicht zeigt vorhandene Markierungen aller vier Arten wie am Desktop und aktualisiert sie nach eigenen und fremden Änderungen ohne Neuaufbau des Gesetzes. Unterstreichen und Hervorheben verwenden den beim Erscheinen der Leiste erfassten Auswahlkontext, nicht die durch das Antippen veränderte DOM-Auswahl. Entfernen löscht die überlappenden Einträge sofort ohne Bestätigung, auch Kommentare und Verweise. Ablehnungen, Konflikte und Speicherfehler melden dieselben Banner wie am Desktop. Ein Kontextmenü gibt es nicht; Langdruck bleibt native Textauswahl, auch auf markiertem Text.

Cmd+U bzw. Cmd+Umschalt+U auf iPhone und iPad, Strg+U bzw. Strg+Umschalt+U auf Android unterstreichen bzw. heben hervor, solange die Auswahlleiste sichtbar ist, der Gesetzestext bedienbar ist und keine Eingabe fokussiert ist. Sie lösen genau die Aktion des Leistensymbols aus und beenden die Leiste. Ohne Leiste (keine Auswahl, Markierungen deaktiviert, verdeckte Ebene) bleibt die Taste unbehandelt; einen Hinweisbanner wie am Desktop bei deaktivierten Markierungen gibt es dabei nicht.

MobileApp besitzt genau eine gesetzesübergreifende Markierungshistorie im Arbeitsspeicher. Sie bleibt über Gesetzeswechsel, Overlays und einen warmen Hintergrundwechsel erhalten. Nach einem Kaltstart ist sie leer. Eine neu bestätigte Markierungsaktion verwirft die Möglichkeit, frühere rückgängig gemachte Aktionen zu wiederholen. [Gemeinsamer Aktionskern](../../src/hooks/markierungen/aktionskern/aktionskern.index.ts)

In allen Varianten des Menüs steht **Markierungen** als erste Zeile. Die beiden Schaltflächen für Rückgängig und Wiederholen sind bei leerer Richtung oder während einer laufenden Historienaktion deaktiviert. Eine erfolgreiche Aktion schließt das Menü und lässt die darunterliegende Ansicht und den fachlichen Verlauf bestehen. Danach erscheint der gemeinsame [Erfolgsbanner](banner.md#bedienung-bedienhinweis-5-s); Ausführung und Rückmeldung teilt Mobile mit dem Desktop ([useMarkierungshistorie.ts](../../src/hooks/markierungen/useMarkierungshistorie.ts)). Ohne vollständigen Erfolg bleibt das Menü geöffnet.

Mit Hardwaretastatur gelten Cmd+Z und Cmd+Umschalt+Z auf iPhone und iPad sowie Strg+Z und Strg+Umschalt+Z auf Android in der unüberdeckten Gesetzestextansicht. Bei fokussierter Eingabe oder IME-Komposition behält das Betriebssystem die Tasten. Eine erfolgreiche Ausführung zeigt denselben Banner.

## Gesetzeskopf und Gesetzesinformation

Der Gesetzeskopf bleibt oberhalb des scrollbaren Gesetzestextes sichtbar. Er zeigt den linksbündigen Gesetzeskurztitel in einer Zeile mit einem Info-Symbol. Bei engem Platz kürzt die Anzeige den Titel mit einer Ellipse. Das Symbol bleibt sichtbar und der zugängliche Name enthält den vollständigen Kurztitel.

Der gesamte Kopf öffnet die Gesetzesinformation als Vollbildoverlay. Cmd+I auf iPhone und iPad beziehungsweise Strg+I auf Android öffnen dieselbe Ansicht, wenn der Gesetzestext bedienbar und keine Eingabe fokussiert ist. Die Ansicht zeigt die Bezeichnung, Fundstelle, den Umfang und die Importangaben des gerade angezeigten Gesetzes. Sie verwendet denselben Inhalt wie das Desktop-Overlay. Auf schmalen Flächen können Werte unter ihre Bezeichnungen rücken und lange Wörter umbrechen. Der Vollbildrahmen trägt den Scrollbereich. Beim Schließen bleiben die aktive Norm, der Klappzustand und die Leseposition erhalten.

## Tastenkürzel, Datenschutz und Über LexLata

Die Tastenkürzelübersicht ist auch ohne angeschlossene Hardwaretastatur verfügbar. Sie zeigt die redaktionell ausgewählten Belegungen der Desktop-Übersicht, soweit die jeweilige Aktion auf Mobile angebunden ist. Bei einer zusammengefassten Zeile erscheinen nur freigegebene Belegungen. Leere Abschnitte entfallen. Die Anzeige verwendet Cmd auf iPhone und iPad und Strg auf Android.

Datenschutz und Über LexLata verwenden dieselben Textquellen und dieselbe geschützte Markdown-Darstellung wie auf dem Desktop. Über LexLata ergänzt die Version, sobald sie ermittelt ist, und lädt die Drittlizenzen erst beim Aufklappen. Fehlgeschlagene Abrufe werden angezeigt. Ein Ergebnis nach dem Schließen verändert die Ansicht nicht mehr.

Der gemeinsame Vollbildrahmen scrollt den Hauptinhalt jeder Ansicht. Datenschutz-Tabellen können bei Bedarf innerhalb ihrer eigenen Zeilenbreite horizontal gescrollt werden. Lange Lizenzzeilen brechen um.

## Kommentar

Die Sprechblase in der Auswahlleiste öffnet **Kommentar** mit dem erfassten Bezugstext. Über **Bezug auf markierten Text** lässt sich vor dem Speichern auf einen pauschalen Kommentar umstellen. Antippen des Kommentarsymbols im Gesetzestext öffnet den bestehenden Kommentar. Cmd/Strg+Umschalt+K verwendet die gewählte Textstelle oder bei bewusst fehlender Auswahl das geeignete aktive Element. Eine ungültige Auswahl ergibt keinen pauschalen Kommentar.

Ein neuer Kommentar erhält den Eingabefokus. Beim Öffnen eines bestehenden Kommentars erscheint die eingestellte Tastatur erst nach Antippen des Felds. Die System-Schreibunterstützung ist zugelassen. Enter und ↵ in der LexLata-Tastatur erzeugen im mobilen Kommentar einen Zeilenumbruch. **Speichern** steht oben rechts. Das Desktop-Hilfsfenster verwendet dieselben Felder mit **Speichern** an der bisherigen Stelle. Dort speichert Enter und Umschalt+Enter fügt einen Zeilenumbruch ein.

Der Zurück-Pfeil, Esc, die iOS-Randwischgeste und Android-System-Zurück nach Tastatur und Systemdialogen nutzen dieselbe Schließentscheidung. Nach erfolgreicher Speicherung geht die bestätigte Aktion direkt in die Markierungshistorie der App ein. Die Rückkehr erhält Klappzustand, Leseposition und aktives Element. Die Auswahlleiste bleibt geschlossen. Bei Speicherfehlern bleiben Eingabe und Overlay erhalten.

## Banner

Lage, Überlänge, Wischen und laufende Vorgänge der mobilen Banner regelt [Banner](banner.md).

## Schließentscheidung für Overlays

Der Overlay-Rahmen kann neben einer Sperre und einer einfachen Bestätigung eine
asynchrone Schließentscheidung melden. Einzelne Schließversuche und Zielwechsel
nutzen denselben Vertrag. Für einen Zielwechsel werden alle betroffenen Ebenen
von oben nach unten geprüft. Der Stapel wird erst entfernt, wenn alle Ebenen
zustimmen und die Öffnungssteuerung den Zielwechsel bestätigt. Ein geänderter
Stapel entwertet die laufende Entscheidung. Eine neue Zielwahl entwertet auch
eine laufende fachliche Schließentscheidung. Eine einfache Bestätigung kann
für denselben Stapel weiterverwendet werden.

Die gemeinsame Schließentscheidung für Markierungsformulare fragt nur bei
geänderter Eingabe nach Speichern, Verwerfen oder Abbrechen. Eine aus der
Rückfrage gestartete Speicherung meldet ihren Abschluss an die
Schließsteuerung. Nach einer Entwertung kann eine verspätete Antwort keine
Speicherung mehr starten. Bereits bestätigte Speicherungen und die tatsächliche
Übernahme ihrer Markierungsaktionen in die Historie werden abgeschlossen.

## Öffnen und Import

Suche, Sammlungen, Normverweise, Tiefenlinks und Öffnen-Links nutzen die gemeinsame
Öffnungssteuerung. Ein Öffnen-Link öffnet den ersten Treffer seines Linktexts in der
Hauptansicht, ohne Treffer oder bei Fehler das Öffnen-Vollbildoverlay mit Linkeingabe
und Meldung. Ist das Suchverzeichnis nicht verlässlich lesbar, wartet der
Öffnen-Link auf den nächsten erfolgreichen Abgleich, sofern keine neuere
Zielwahl folgt ([Öffnen-Links](oeffnen.md#öffnen-links)). Wird ein Gesetzes- oder
Normlink erneut zugestellt, während seine Öffnung noch läuft, läuft sie weiter.
Fortschrittsbanner liegen außerhalb des Overlay-Stacks.
Bei einem Lade- oder Importfehler bleiben die Ansicht und der Stapel erhalten;
Importangebote aus dem Öffnen zeigen Ladesymbol, Sperrhinweis und Fehler in
der Trefferzeile ([Import aus dem Öffnen](oeffnen.md#import-aus-dem-öffnen)).
Fehlt nur die gewünschte Norm, zeigt LexLata das Gesetz mit einem Hinweis.
Bei einem bestätigten Zielwechsel schließt der gesamte Stapel. Schließt die
Nutzerin oder der Nutzer ein Overlay vorher, verfällt dessen ausstehende
Zielwahl. Die Bestandsänderungen eines bereits gestarteten Imports bleiben
erhalten; seine Befunde erscheinen als Banner „Importiert“. Importquellen, einschließlich Baden-Württemberg, und weitere Suchregeln stehen unter [Öffnen](oeffnen.md#mobile).

Die Exportbedienung und die native Anbindung stehen unter [Mobiler Dateiaustausch](mobiler-dateiaustausch.md).

## Verweisformular

Die Auswahlleiste öffnet **Verweis** mit dem gewählten Bezug. Überlappt die Auswahl genau einen vorhandenen Verweis, öffnet der Stift dessen ursprünglichen Bezug und Verweistext. **Bezug auf markierten Text** lässt sich bei zuordenbarer Textstelle abwählen. Cmd/Strg+K verwendet eine gültige Auswahl oder ohne Auswahl das geeignete aktive Element. Ein ungültig gewordener Auswahlkontext bricht die Anfrage ab.

Das gemeinsame Verweisformular nimmt eine vollständige Normkette auf. Mobile fokussiert das Feld beim Öffnen mit der eingestellten Tastatur und deaktiviert die Schreibunterstützung. **Speichern** steht oben rechts. Fehlende Gesetze und Normen zeigen die verfügbaren Import-, Aktualisierungs- und Speicheraktionen unter den Meldungen. Enter und **Fertig** der LexLata-Tastatur lösen dieselbe Hauptaktion aus. Bei geänderten Eingaben gilt die gemeinsame Schließrückfrage für Pfeil, Esc, System-Zurück, Randgeste und Zielwechsel. Während eines laufenden Speicherns oder Imports bleibt das Overlay gesperrt. Bestätigte Markierungsaktionen gehen direkt in die Historie des Hauptfensters ein. Der Abschluss schließt nur das Verweisoverlay und kehrt zur bisherigen Ansicht zurück.

Import und Aktualisierung laufen über den gemeinsamen Bestand. Übernimmt dieser eine neue Fassung des sichtbaren Gesetzes, stellt die mobile Ansicht die aktive Stelle anhand der vorhandenen XML-ID oder der gemeinsamen Rückfallregel wieder her. Ohne Inhaltsänderung bleibt der Ansichtszustand erhalten. Eine Aktualisierung löst keinen Öffnungsauftrag und keinen Sprung im fachlichen Verlauf aus.

## Verweisziele im Gesetzestext

Antippen folgt getaggten Verweisen und den verlinkten Teilen einer Verweismarkierung. Jeder verlinkte Teil einer mehrgliedrigen Verweismarkierung öffnet sein eigenes Ziel. Der unterstrichene Bezugstext und unverlinkte Teile des angehängten Verweistexts lösen keinen Verweissprung aus. Bei aktiver Textauswahl wird kein Verweis geöffnet.

Desktop und Mobile bilden aus dem Verweisziel und seiner Ausgangsstelle denselben Öffnungsauftrag. Ein ganzes Gesetz öffnet nach den üblichen Startregeln ohne Normwunsch. Für eine konkrete Norm bleiben die gemeinsame Zielauflösung, die Importregeln und bei fehlender Norm die gemeinsame Rückfallregel maßgeblich. Mobile wechselt die Hauptansicht über den Schließvertrag der Overlays und führt den fachlichen Verlauf nach den gewöhnlichen Sprungregeln.
