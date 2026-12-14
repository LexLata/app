# Suchansicht aus Nutzersicht

Diese Übersicht fasst zusammen, wie die Suchansicht im Normmodus Eingaben deutet, Treffer ordnet und Importangebote macht. Fachbegriffe nach dem [Glossar](../GLOSSAR.md). Maßgeblich ist die [Trefferberechnung](../../src/lib/domain/app/oeffnen/oeffnen.index.ts); die Beispiele sind durch ihre Tests abgedeckt (`oeffnenBeispieltabellen.test.ts`, `oeffnenTrefferregeln.test.ts`, `oeffnenVorschlaege.test.ts`, `oeffnenReihenfolge.test.ts`).

Die Regeln gelten für das Suchoverlay und auf Mobile auch für die Suchansicht als Hauptansicht. Die Unterschiede der mobilen Bedienung stehen unter [Mobile](#mobile).

**Gesetzesrangliste:** redaktionell festgelegte Liste wichtiger Gesetze ([gesetzesrangliste.json](../../src/lib/domain/app/oeffnen/gesetzesrangliste.json), beginnt mit BGB, GG, StGB, ZPO, VwGO). Jeder Eintrag ist eine vollständige Gesetzesreferenz (Kurztitel und Normgeber); die Position bestimmt den Rang. Sie bestimmt vor allem die Reihenfolge der Importangebote und füllt die Vorschläge bei leerer Eingabe.

Arbeitsbegriffe: **Hauptnorm** = Norm mit Normpräfix (zB § 1, Art. 1, Regel 1). **Nebennorm** = Norm ohne Normpräfix, außer Erwägungsgrund, gefunden über ihre erste Zahl (Anlage 1, Anhang 1, Muster 1).

## Eingaben

| Eingabe                        | Bedeutung                                                                                                                                           |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `433`                          | Normzahl ohne Normpräfix: § 433, Art. 433, Can. 433, Regel 433 oder Nr. 433, je nachdem, was das Gesetz hat; zusätzlich Nebennormen (zB Anlage 433) |
| `§ 433`, `§433`                | nur Normen mit §; im gemeinten Gesetz auch alle anderen Normpräfixe; keine Nebennormen                                                              |
| `Art. 5`, `Art 5`, `Artikel 5` | Art.-Normen; im gemeinten Gesetz auch alle anderen Normpräfixe; keine Nebennormen                                                                   |
| `229 3`, `Art. 229 § 3`        | Art. 229 § 3 (Gliederungsartikel und § darin); `Art.` und das innere § sind optional; keine Nebennormen                                             |
| `e25`                          | Erwägungsgrund E25; das „e“ steht unmittelbar vor der Zahl; keine Nebennormen                                                                       |
| `433 bgb`, `§ 433 BGB`         | Normeingabe und Gesetzeseingabe zusammen                                                                                                            |
| `bgb`, `bürgerliches`          | nur Gesetzeseingabe: Kurz- oder Langtitel oder ein Teil davon                                                                                       |
| `1GG`, `1 GG`                  | Normzahl und Kurztitel dürfen ohne Leerzeichen zusammenstehen; gilt auch für `433bgb`                                                               |
| `23a`, `23A`                   | Normzahl mit Buchstabenzusatz; Groß- und Kleinschreibung gleichgültig                                                                               |
| leer, `§`                      | Vorschläge aus Anzeigehistorie und Gesetzesrangliste, siehe [Leere Eingabe](#leere-eingabe); `§` allein (auch mit Leerzeichen) gilt als leer        |

## Normzahl und Norm

| Regel                                                                                                                    | Beispiel                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Es zählt die ganze Normzahl.                                                                                             | `23` findet § 23, nicht § 123, § 230 oder § 23a; `23a` findet § 23a, nicht § 23ab                                                               |
| Sammelnormen zählen alle genannten Zahlen.                                                                               | „§§ 3 bis 6“ findet 3 bis 6; „§§ 3, 5“ findet 3 und 5, nicht 4                                                                                  |
| Bei Nebennormen zählt nur die erste Zahl der Bezeichnung.                                                                | `3` findet „Anlage 3 (zu § 5)“, `5` nicht; „Anhang I“ (römisch) und „Anhang 1a“ werden von `1` nicht gefunden                                   |
| Gibt es eine Normzahl mehrfach, gilt die erste Fundstelle; in Gesetzen mit Gliederungsartikeln gehen Artikel den §§ vor. | zwei Normen „§ 1“: die erste                                                                                                                    |
| Fehlt die Norm im installierten Gesetz, ist es kein Treffer.                                                             | Ausnahme: Gesetze ohne Normpräfix (nur Anlagen oder Muster) öffnen mit Gesetzeseingabe das Gesetz ohne Norm; mit reiner Zahl erscheinen sie nie |

## Welches Gesetz wird durchsucht?

Bei reiner Normeingabe (ohne Gesetzeseingabe) werden alle lesbaren installierten Gesetze durchsucht:

1. Das aktive Gesetz zuerst (nur einmal).
2. Danach die übrigen, zuletzt angezeigte zuerst, dann die übrigen in bisheriger Reihenfolge.
3. Die Suche endet, sobald 30 Treffer erreicht sind.

Gibt es mindestens einen installierten Treffer, erscheinen keine Importangebote. Nur ohne jeden Treffer bietet die Liste Gesetze der Gesetzesrangliste ohne lesbare installierte Fassung zum Import an, in Rangfolge und ohne Normnummer. Eingaben, die ein Zahlentitel sein können (zB `2004/38/EG`), gelten nicht als reine Normeingabe; sie werden wie eine Gesetzeseingabe behandelt.

Wie streng ein Gesetz durchsucht wird, hängt davon ab, ob es gemeint ist:

| Gesetz  | Gilt für                                                                                          | § und Art.                                                                    | Nebennormen                       | Treffer je Gesetz                |
| ------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------- | -------------------------------- |
| gemeint | aktives Gesetz bei reiner Normeingabe; Gesetz mit vollständig eingegebenem Kurztitel (`1 LBO`)    | Normpräfixe tauschbar: `§ 1` findet auch Art. 1 und Can. 1, `Art. 1` auch § 1 | bei `1` alle, nach der Hauptnorm  | Hauptnorm, dann alle Nebennormen |
| übrig   | übrige Gesetze bei reiner Normeingabe; nur teilweise genannte Gesetze (`1 l`, `§ 1 bürgerliches`) | Präfix muss passen; `1` ohne Präfix passt auf jedes                           | nur, wenn es keine Hauptnorm gibt | höchstens einer                  |

In Gesetzen mit Gliederungsartikeln (zB EGBGB) findet eine reine Zahl als übriges Gesetz nur Artikel, nicht die §§ darunter; dafür gibt es `229 3`.

**Artikelkontext:** Liest der Nutzer im aktiven Gesetz gerade in oder auf Art. 246a, findet `§ 4` den § 4 dieses Artikels (Art. 246a § 4) statt Art. 4. Das gilt nur bei Eingabe mit §, nur im gemeinten aktiven Gesetz und nur, wenn der § in diesem Artikel existiert; sonst gilt die normale Auflösung. Der Kontext wird beim Öffnen des Suchoverlays festgehalten.

## Leere Eingabe

Leere Eingabe und `§` allein zeigen höchstens 30 Vorschläge in drei getrennten Blöcken:

1. Zuletzt angezeigte lesbare installierte Gesetze, neueste zuerst.
2. Weitere lesbare installierte Gesetze aus der Gesetzesrangliste, in Rangfolge.
3. Gesetze der Gesetzesrangliste ohne lesbare installierte Fassung als Importangebote, in Rangfolge. Nicht im Importindex vorhandene Einträge entfallen.

Installierte Gesetze, die weder angezeigt wurden noch in der Rangliste stehen, erscheinen erst bei einer Suche. Füllen die ersten beiden Blöcke 30 Plätze, gibt es keine Importangebote. Unlesbare installierte Gesetze erscheinen nicht als installiert; ihr Gesetz kann als Importangebot erscheinen.

## Reihenfolge der Treffer

Bei Gesetzeseingabe stehen installierte Gesetze und Importangebote in einer Liste, abgeschnitten nach der Sortierung bei höchstens 30 Treffern.

| Rang | Treffer                                                                                                             | Sortierung innerhalb                                                    |
| ---- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1    | installiert, Kurztitel (bei EU-Gesetzen auch ein vollständiger Alternativname) entspricht der Gesetzeseingabe genau | zuletzt angezeigt zuerst, dann Normgeber                                |
| 2    | Importangebot, Kurztitel oder Alternativname entspricht genau                                                       | Bund, EU, Baden-Württemberg                                             |
| 3    | installiert, EG-Variante entspricht genau (`bgbeg` für EGBGB)                                                       | wie Rang 1                                                              |
| 4    | Importangebot, EG-Variante entspricht genau                                                                         | wie Rang 2                                                              |
| 5    | installiert, Teiltreffer                                                                                            | Stufe, dann zuletzt angezeigt zuerst, dann alphabetisch, dann Normgeber |
| 6    | Importangebot, Teiltreffer                                                                                          | Stufe, dann Gesetzesrangliste, dann alphabetisch, dann Normgeber        |

Teiltreffer ordnen sich nach Stufen:

| Stufe | Teiltreffer, wenn                             |
| ----- | --------------------------------------------- |
| 1     | der Kurztitel mit der Gesetzeseingabe beginnt |
| 2     | der Kurztitel die Gesetzeseingabe enthält     |
| 3     | nur der Langtitel die Gesetzeseingabe enthält |

- Normgeber: Bund vor EU vor Baden-Württemberg; bei `EUV` EU zuerst.
- EG-Variante: Beginnt oder endet die Gesetzeseingabe mit „EG“, gilt die Schreibweise mit EG am anderen Ende als EG-Variante (`stgbeg` ↔ `egstgb`). Ein Gesetz, das genau so heißt wie eingegeben, steht vor der EG-Variante, auch wenn nur diese installiert ist. Mit Normeingabe (`Art. 229 § 3 BGBEG`) wird die Norm im zugeordneten Gesetz aufgelöst, auch nach dem Import. Die Variante macht keinen ausgeblendeten Durchführungsrechtsakt sichtbar.
- Gesetzesrangliste: Innerhalb derselben Stufe stehen Importangebote aus der Rangliste in Rangfolge vor den übrigen; zB bei `g` GVG vor GBO. Exakte Treffer (Rang 1 bis 4) und die Reihenfolge installierter Treffer bleiben davon unberührt; `gbo` zeigt GBO zuerst.
- Innerhalb eines Gesetzes steht die Hauptnorm vor den Nebennormen, diese in Textreihenfolge.

## Importangebote

| Frage                        | Regel                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wann gibt es Angebote?       | Bei Gesetzeseingabe (`bgb`, `433 bgb`, `e25 dsgvo`) und bei Eingaben, die ein Zahlentitel sein können (`2004/38/EG`). Bei leerer Eingabe und `§` Gesetze der Gesetzesrangliste, solange weniger als 30 installierte Vorschläge bestehen. Bei reiner Normeingabe (`433`, `§ 1`, `229 3`, `e1`) nur ohne jeden installierten Treffer, dann Gesetze der Gesetzesrangliste |
| Nur bei aktuellem Index?     | Ja. Importangebote erscheinen nur aus einem aktuellen Importindex; installierte Treffer hängen davon nicht ab                                                                                                                                                                                                                                                          |
| Woher?                       | Importindex Bund (gesetze-im-internet.de), Baden-Württemberg (landesrecht-bw.de), EU (eur-lex.europa.eu); die Zeile nennt die Quelle                                                                                                                                                                                                                                   |
| Wann ausgeblendet?           | Das Gesetz (gleicher Normgeber und Kurztitel) ist installiert. EU-Durchführungsrechtsakte, außer die Einstellung „Durchführungsrechtsakte in „Gesetz oder Norm öffnen“ anzeigen“ ist an oder der Kurztitel entspricht der gesamten Eingabe                                                                                                                             |
| Wie gefunden?                | Wie installierte Teiltreffer (Stufen oben). EU-Rechtsakte zusätzlich über vollständig eingegebene Alternativnamen (nicht über Namensteile; die Zeile zeigt dann den gefundenen Namen) und aus der CELEX-Nummer abgeleitete Kurztitel. `egstgb` und `stgbeg` finden dasselbe Gesetz (EG-Variante, siehe [Reihenfolge](#reihenfolge-der-treffer))                        |
| Mit Norm?                    | Importangebote zeigen nie eine Normnummer, weil die Normstruktur erst nach dem Import bekannt ist. Die eingegebene Norm wird mitgenommen: Nach dem Import wird sie aufgelöst und geöffnet; fehlt sie, öffnet das Gesetz ohne Norm mit dem Hinweis, dass die gewünschte Norm nicht gefunden wurde                                                                       |
| Auswahl?                     | Enter oder Klick importiert und öffnet im aktuellen Tab, Strg/⌘+Enter im neuen Tab (Desktop). Anzeige und Bedienung während des Imports: siehe [Import aus dem Öffnen](#import-aus-dem-öffnen)                                                                                                                                                                         |
| Wann wird der Index geladen? | Nur bei Bedarf: bei Gesetzeseingabe und möglichem Zahlentitel, bei leerer Eingabe mit weniger als 30 installierten Vorschlägen und bei reiner Normeingabe ohne installierten Treffer. Sonst wird er nicht geladen und es kann sofort ausgewählt werden                                                                                                                 |
| Index wird noch geladen?     | „Importangebote werden geladen …“; solange ist keine Auswahl möglich, auch nicht für installierte Treffer. Danach gilt die endgültige Reihenfolge einschließlich exakter Importangebote. Desktop und Mobile laden den Index kurz nach dem Start im Hintergrund vor, bei sichtbarer Suchansicht ohne Verzögerung ([App-Start](app-start.md))                            |
| Laden fehlgeschlagen?        | „Importangebote konnten nicht geladen werden.“ statt „Kein Treffer“; installierte Treffer und Angebote der erfolgreich geladenen Quellen bleiben wählbar                                                                                                                                                                                                               |

## Import aus dem Öffnen

Desktop und Mobile zeigen den Import eines gewählten Importangebots gleich an
([Importanzeige je Trefferzeile](../../src/hooks/oeffnen-treffer/oeffnen-treffer.index.ts),
[Trefferzeile](../../src/components/oeffnen-bausteine/OeffnenTrefferZeile.tsx)):

- Während des Imports dreht sich ein Ladesymbol in der Trefferzeile; ein Fortschrittsbanner erscheint nicht.
- Wartet der Import auf ein anderswo gerade gespeichertes Gesetz, nennt die zweite Zeile des Treffers das („… wird gerade an anderer Stelle gespeichert. Es wird danach geöffnet …“).
- Ein Fehler steht als zweite Zeile im Treffer: „Das Gesetz konnte nicht importiert werden.“, bei fehlender Verbindung die Meldung der Quelle, bei einem nicht verfügbaren Angebot „‚…‘ ist für den Import nicht verfügbar.“. Erneutes Wählen der Zeile versucht es erneut, sofern der Fehler wiederholbar ist. Eine neue Eingabe entfernt die Fehlerzeile. Filtert Weitertippen die Zeile heraus, erscheint ihr Fehler stattdessen als Banner, bei wiederholbarem Fehler mit „Erneut versuchen“; eine neue Wahl, das Zurücksetzen der Eingabe oder das Schließen der Ansicht verwirft dieses Banner.
- Eine Statusmeldung (`role="status"`) kündigt Import, Sperrhinweis und Fehler für Bildschirmleser an.
- Suchfeld, Trefferliste und Schließen bleiben bedienbar. Die Wahl eines anderen Treffers ersetzt die ausstehende Öffnung. Dasselbe gilt für dieselbe Trefferzeile mit geänderter Normeingabe: Das Ladesymbol bleibt stehen, der Abruf der Quelle wird geteilt, geöffnet wird die neue Norm. Eine unveränderte erneute Wahl während des Imports bleibt wirkungslos. Schließen oder Ablösung verwirft die Öffnung ohne Fehlermeldung; der Import läuft im Hintergrund zu Ende.
- Befunde des Imports erscheinen als Banner „Importiert“, auch wenn die Öffnung inzwischen verworfen ist; das Gesetz wird dann nicht geöffnet. Lief derselbe Import schon vorher, etwa über einen Tiefenlink, erscheinen Befunde aus der Zeit vor der Wahl sofort im üblichen Banner und nur die späteren unter „Importiert“; jeder Befund wird genau einmal genannt.
- Nach erfolgreicher Anzeige schließt das Suchoverlay bzw. die Suchansicht als Hauptansicht wechselt zum Gesetz. Der Desktop meldet einen Verbindungsfehler zusätzlich an die Einführung.

Die Steuerung des Imports übernimmt die [gemeinsame Öffnungssteuerung](#gemeinsame-öffnungssteuerung).

## Mobile

Der [mobile Normmodus](../../src/mobile/screens/MobileNormmodusErgebnisse.tsx)
verwendet das angezeigte Gesetz als aktives Gesetz, im Suchoverlay
dessen aktives Element als Artikelkontext, und dieselbe
[Vorschlagsermittlung](../../src/hooks/oeffnen-treffer/oeffnen-treffer.index.ts)
wie auf dem Desktop (Treffer, Importindex bei Bedarf, Hinweise, Auswahlsperre).
Ob EU-Durchführungsrechtsakte in den Vorschlägen erscheinen, steuert die
gemeinsame Einstellung **Durchführungsrechtsakte in „Gesetz oder Norm öffnen“ anzeigen**.
Ein exakt eingegebener Kurztitel findet den Durchführungsrechtsakt auch bei
ausgeschalteter Einstellung. Die mobile Suche bietet wie der Desktop Bund,
EU, Baden-Württemberg und die mitgelieferte EMRK zum Import an. Landesrecht
Baden-Württemberg wird auf allen Plattformen in einer unsichtbaren
Browseransicht abgerufen ([Landesrechtsabruf](../../src-tauri/src/landesrecht_import.rs)).
Auf Android setzt das eine Android System WebView mit getrennten
Browserprofilen voraus; sonst scheitert der Import mit dem Hinweis, die
WebView zu aktualisieren. Android gibt benutzte Browserprofile erst nach
einem App-Neustart frei; der Abruf nutzt deshalb höchstens vier feste Profile
(eines je gleichzeitigem Abruf), leert sie vor jedem Abruf und löscht sie beim
ersten Abruf nach dem App-Start. Die genaue Ursache eines Importfehlers wird
protokolliert, die Trefferzeile nennt nur die allgemeine Meldung. Die Aktualisierung
des Importindex bleibt dem Desktop vorbehalten.
Die Treffer stehen jeweils in einer Zeile. Bei Platzmangel wird zuerst der
Langtitel gekürzt. Tippen öffnet den angetippten Treffer. Die Hardware-Pfeile
↑ und ↓ markieren sichtbare Treffer, auch bei fokussierter Trefferzeile
([Tastenbedienung](../../src/mobile/components/useMobileTrefferlistenBedienung.ts);
die [Markierung](../../src/hooks/suchsteuerung/useZeilenmarkierung.ts) teilen beide
Suchmodi und Plattformen, die erste Zeile ist vorab markiert). Enter und die Fertig-Taste der
LexLata-Tastatur öffnen den markierten oder den ersten Treffer; solange der
benötigte Importindex lädt, bleiben Tippen, Enter und Fertig wie auf dem Desktop
wirkungslos. Suche und Trefferliste bleiben auch während eines Imports bedienbar.
Bei einer angefragten Norm löst LexLata das Ziel im aktualisierten
Suchverzeichnis auf. Fehlt die Norm oder konnte das Suchverzeichnis noch
nicht vorbereitet werden, erscheint das importierte Gesetz an seiner
üblichen Startstelle mit dem jeweiligen Hinweis. Ein reiner Gesetzestitel
benötigt keine Normauflösung.

## Wechsel zur Volltextsuche

Normmodus und Volltextmodus sind Suchmodi derselben Suchansicht; die Suchsitzung bleibt beim Moduswechsel bestehen. Außerhalb des Minimalistischen Modus wechselt die Modusleiste unter dem Suchfeld zwischen beiden; während der Einführung und eines Imports bleibt sie sichtbar, ist aber gesperrt. Tastenkürzel wechseln in jedem Modus. Der Suchtext bleibt dabei unverändert. Die Volltextsuche beginnt im angezeigten Gesetz, ohne Gesetz in allen installierten Gesetzen.

Findet Öffnen nach abgeschlossener Suche nichts, folgt auf „Keine Gesetze oder Normen gefunden“ die Aktion „‹Suchtext› im Volltext suchen“. Umgekehrt bietet die Volltextsuche bei normtypischem Beginn (Ziffer, §, Art., Paragraf, Erwägungsgrund) oder exakt eingegebenem bekannten Kurztitel als erste Zeile „Gesetz oder Norm öffnen“ an. Die Aktion wechselt nur die Funktion; Zielwahl und Import geschehen erst im Öffnen. Kurztitel nicht installierter Gesetze erkennt sie über den lokalen Importindex ([Erkennung](../../src/lib/domain/app/oeffnen/oeffnenWechselangebot.ts)).

## Gemeinsame Öffnungssteuerung

[Öffnungssteuerung](../../src/hooks/oeffnungssteuerung/oeffnungssteuerung.index.ts)
prüft den Bestand, lädt die aktuelle Fassung und löst ausdrückliche Normziele
auf, einschließlich der besonderen Lesezeichenauflösung. Für Verweise und
Tiefenlinks kann sie fehlende Gesetze aus den vorhandenen gemeinsamen
Quellen importieren. Auch die Auswahl eines Importangebots und der Öffnen-Link
nutzen diesen Ablauf. Die Anzeige hängt vom Öffnungsweg ab
([Trefferzeile](#import-aus-dem-öffnen), [Öffnen-Link](#öffnen-links)).
Ein installiertes, unlesbares Gesetz wird beim Öffnen nicht durch einen
Import ersetzt. Fehler beim Nachtragen ins Suchverzeichnis nach einem Import werden auf jedem Öffnungsweg gemeldet: nach der Wahl eines Importangebots unter „Importiert“, sonst im Dateibefund-Banner.

Ein Volltexttreffer (Desktop und Mobil) öffnet nur installierte Gesetze und
genau die gefundene Norm (`exaktesNormziel`): kein Import, kein Ausweichen auf
das Gesetz ohne Norm; fehlt die Norm, bleibt die Ansicht stehen. Die übrigen
Öffnungswege zeigen bei fehlender Norm das Gesetz mit Hinweis.

Der Desktop behält die Tabwahl und seine getrennte Startwiederherstellung.

Eine neuere ausdrückliche Zielwahl löst die ältere Öffnungsabsicht ab,
einschließlich ihrer noch laufenden Linksuche, einer vorgemerkten Wiederholung
und verspäteter Rückmeldungen. Ausdrückliche Zielwahlen sind neue Aufträge
etwa aus Öffnen, Sammlungen, Verweisen, Verlauf und Links sowie „Erneut
versuchen“ im Fehlerbanner und das Wiederöffnen eines geschlossenen Tabs (⇧⌘T).
Keine Zielwahl sind Weitertippen, das Schließen von Overlays oder Tabs und die
erneute Zustellung eines Links, dessen Öffnung noch läuft: Wird ein Gesetzes-
oder Normlink erneut zugestellt, während seine Öffnung läuft, läuft sie weiter
(entschieden 07.12.2026, A7). Gleichzeitige Öffnungen derselben
Gesetzesreferenz im selben Fenster teilen einen laufenden Import, der nach einer
Ablösung noch den Bestand und das Suchverzeichnis ergänzen kann. Am Mobilgerät
entwertet das Entfernen eines Overlays dessen offene Aufträge. Ein
Zielwechsel wird bei der tatsächlichen Übernahme bestätigt und schließt
anschließend den Stapel. Bei einer Öffnung ohne Normziel bleibt die Stelle
im bereits angezeigten Gesetz derselben Fassung erhalten. Bei einem Fassungstausch
hat ein ausdrückliches Ziel Vorrang. Sonst behalten Desktop und Mobile die
bisher aktive Stelle, sofern ihre XML-ID in der neuen Fassung vorhanden ist.
Andernfalls greifen sie auf die gespeicherte Aktivierung zurück. Ein
ausdrücklicher Sprung kann dieselbe Norm erneut zeigen.

Verlaufsbefehle öffnen im Desktop-Ausgangstab oder in der mobilen
Hauptansicht und warten auf das Aktivierungsecho. Fehlt das Normziel, zeigt
die Öffnung das ladbare Gesetz mit Hinweis und meldet das tatsächlich
vorgegebene aktive Element vor dem fehlgeschlagenen Zielabschluss. Eine Wiederholung
aus dem Fehlerbanner beginnt erst nach Freigabe durch den Verlaufsbesitzer.
Die [Banner-Doku](banner.md) beschreibt die Rückmeldung bei laufenden Importen.
Den Umgang mit Zeiger und Lesefrist beschreibt der [Verlauf](verlauf.md).

## Öffnen-Links

Der [öffentliche Öffnen-Link](adressierungsformat-eingefroren.md#öffentlicher-öffnen-link-additiv) nutzt dieselbe Trefferberechnung, aber ohne aktives Gesetz, ohne Reihenfolge nach zuletzt angezeigt und ohne die Einstellung zu Durchführungsrechtsakten: Normeingaben durchsuchen alle installierten Gesetze in Listenreihenfolge, geöffnet wird der erste Treffer (in beiden Apps, entschieden 07.12.2026, A6). Ein Importangebot wird über die gemeinsame Öffnungssteuerung importiert (mit Fortschrittsbanner). Ergänzende Vorschläge (leere Eingabe, `§` allein, Rangliste bei erfolgloser reiner Normeingabe) öffnet der Link nie. Ohne Treffer erscheint das Suchoverlay mit der Linkeingabe und der Meldung „Kein Treffer für diesen Link.“, bei einem Importfehler mit demselben Text wie im Öffnen; die Meldung verschwindet, sobald die Eingabe geändert wird. Die Suche des Links ([gemeinsame Ausführung](../../src/hooks/useOeffnenLinkNavigation.ts)) gilt in beiden Apps. Getrennt sind nur Zustellung und Auftragsfolge: am Desktop über den nativen Empfänger mit Fensterwahl, auf Mobile über die [mobile Ausführung](../../src/mobile/useMobileOeffnenLinks.ts) in der Hauptansicht. Ein neuerer Öffnen-Link oder eine andere ausdrückliche Zielwahl löst den laufenden Öffnen-Link samt dessen Öffnung ab. Ein beim Start zugestellter Öffnen-Link läuft erst nach dem Startabschluss und überschreibt die Wiederherstellung nicht vorher; ein später zugestellter Gesetzes- oder Normlink hat Vorrang (zur Desktop-Ausnahme [FU-60](funktionsunterschiede.md#tiefenlinks-und-öffnen-links)).

Steht der Treffer noch nicht verlässlich fest, wartet der Link: Bleibt das Suchverzeichnis auch nach seiner Vorbereitung unlesbar, erscheint einmal das Suchoverlay mit der Linkeingabe und der Meldung „Das Gesetz konnte nicht verlässlich geladen werden.“. Ist der Importindex für die Suche nicht aktuell oder wird während eines Imports der Bestand unlesbar, wartet der Link ohne Meldung. Nach dem nächsten erfolgreichen Suchverzeichnisabgleich versucht die App den Link höchstens einmal erneut, ohne die Meldung zu wiederholen; eine inzwischen getroffene neuere Zielwahl verwirft ihn. Ein echter Leertreffer und ein bereits verlässlich gewählter Treffer werden nicht wiederholt; für dessen Öffnung gelten fehlendes Normziel und Ladefehler wie bei den übrigen Öffnungswegen.

## Gesetzesvorgangssperre und Normziel

Solange ein anderer Vorgang die Sperre derselben vollständigen Gesetzesreferenz hält,
warten Importe der gemeinsamen Öffnungssteuerung, auch aus dem Öffnen, höchstens 30 Sekunden auf die Gesetzesvorgangssperre und lesen anschließend den aktuellen Bestand. Ein lesbares Gesetz
wird geöffnet. Ein unlesbarer Bestand wird als Ladefehler gemeldet. Fehlt das
Gesetz bei bestätigter Freigabe weiterhin, folgt genau ein neuer Importversuch
mit derselben Quelle und Abrufkennung. Bei erneuter Konkurrenz wird der Bestand
noch einmal gelesen. Ohne bestätigte Freigabe oder bei einem Fehler der
Sperrabfrage erfolgt kein neuer Import. Die Frist begrenzt das Warten. Die gehaltene Sperre läuft während des App-Prozesses zeitlich nicht ab.

Kann ein ausdrücklich gewünschtes Normziel nach dem Import nicht ermittelt
werden, öffnet sich das Gesetz an der üblichen Startstelle. Ein kurzer
Bedienhinweis nach bestätigter Öffnung unterscheidet eine tatsächlich fehlende
Norm von einem noch nicht vorbereiteten Suchverzeichnis.

## Gesetze auf dem Desktop aktualisieren

Die Ansicht „Gesetze aktualisieren“ prüft installierte Gesetze mit Eintrag im Importindex. Die Sammelaktion übernimmt beim Auslösen die aktuell angezeigten Suchtreffer. Weitere Eingaben ins Suchfeld ändern den laufenden Auftrag nicht. „Zuletzt geprüft“ zeigt die älteste Quellabrufzeit aller ungeschützten aktualisierbaren Gesetze unabhängig von der Suche; fehlt einem davon eine gültige Quellabrufzeit, steht dort „–“. Bei eingeschalteter LexLata-Datenbank wählt der standardmäßig gesetzte Haken „Wenn möglich über die LexLata-Datenbank aktualisieren“ den Weg der Sammelaktion ([LexLata-Datenbank](datenbank.md#5-wann-aktualisiert-die-app)). Ohne Datenbankweg warnt die Ansicht ab 20 ungeschützten Treffern vor den Direktabrufen.

Bei einem Sammelauftrag zeigt die Fußzeile die Zahl abgeschlossener Prüfversuche einschließlich fehlgeschlagener Versuche. Der Sammelbutton wird zur Abbruchaktion. Bei einer Einzelaktualisierung übernimmt der Button der betreffenden Zeile den Abbruch. Die Abbruchanforderung verhindert weitere Starts innerhalb des Auftrags. Laufende kritische Arbeiten schließen kontrolliert ab, bestätigte Ergebnisse bleiben erhalten. Enter im Suchfeld startet die verfügbare Sammelaktion. Abbrechen per Tastatur setzt den Fokus auf dem Abbruchbutton voraus.

Das Schließen der Ansicht beendet den Auftrag nicht. Geänderte Fassungen übernimmt der Bestandsabgleich in offene Tabs ohne Verlaufseintrag. Unveränderte Fassungen behalten ihre Textdarstellung und erhalten das neue Prüfdatum. Die Anzeige beim Abschluss richtet sich nach der Sichtbarkeit der Ansicht. Siehe [Banner](banner.md#vorgänge-öffnen-aktualisieren-datei-import-hilfsfenster).
