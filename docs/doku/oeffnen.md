# Öffnen-Overlay aus Nutzersicht

Diese Übersicht fasst zusammen, wie das Öffnen-Overlay Eingaben deutet, Treffer ordnet und Importangebote macht. Fachbegriffe nach dem [Glossar](../GLOSSAR.md). Maßgeblich ist die [Trefferberechnung](../../src/lib/domain/app/oeffnen/oeffnen.index.ts); die Beispiele sind durch ihre Tests abgedeckt (`oeffnenBeispieltabellen.test.ts`, `oeffnenTrefferregeln.test.ts`, `oeffnenVorschlaege.test.ts`, `oeffnenReihenfolge.test.ts`).

Beschrieben ist das Öffnen-Overlay auf Desktop. Der Öffnen-Screen auf Mobile folgt denselben Regeln, siehe [Mobile](#mobile).

**Gesetzesrangliste:** redaktionell festgelegte Liste wichtiger Gesetze ([gesetzesrangliste.json](../../src/lib/domain/app/oeffnen/gesetzesrangliste.json), beginnt mit BGB, GG, StGB, ZPO, VwGO). Jeder Eintrag ist eine vollständige Gesetzesreferenz (Kurztitel und Normgeber); die Position bestimmt den Rang. Sie bestimmt vor allem die Reihenfolge der Importangebote und füllt die Vorschläge bei leerer Eingabe.

Arbeitsbegriffe: **Hauptnorm** = Norm mit Normpräfix (zB § 1, Art. 1, Regel 1). **Nebennorm** = Norm ohne Normpräfix, außer Erwägungsgrund, gefunden über ihre erste Zahl (Anlage 1, Anhang 1, Muster 1).

## Eingaben

| Eingabe                        | Bedeutung                                                                                                                                           |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `433`                          | Normzahl ohne Normpräfix: § 433, Art. 433, Can. 433, Regel 433 oder Nr. 433, je nachdem, was das Gesetz hat; zusätzlich Nebennormen (zB Anlage 433) |
| `§ 433`, `§433`                | nur Normen mit §; im gemeinten Gesetz auch alle anderen Normpräfixe; keine Nebennormen                                                              |
| `Art. 5`, `Art 5`, `Artikel 5` | Art.-Normen; im gemeinten Gesetz auch alle anderen Normpräfixe; keine Nebennormen                                                                   |
| `229 3`                        | Art. 229 § 3 (Gliederungsartikel und § darin); keine Nebennormen                                                                                    |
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

**Artikelkontext:** Liest der Nutzer im aktiven Gesetz gerade in oder auf Art. 246a, findet `§ 4` den § 4 dieses Artikels (Art. 246a § 4) statt Art. 4. Das gilt nur bei Eingabe mit §, nur im gemeinten aktiven Gesetz und nur, wenn der § in diesem Artikel existiert; sonst gilt die normale Auflösung. Der Kontext wird beim Öffnen des Öffnen-Overlays festgehalten.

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
| 3    | installiert, Teiltreffer                                                                                            | Stufe, dann zuletzt angezeigt zuerst, dann alphabetisch, dann Normgeber |
| 4    | Importangebot, Teiltreffer                                                                                          | Stufe, dann Gesetzesrangliste, dann alphabetisch, dann Normgeber        |

Teiltreffer ordnen sich nach Stufen:

| Stufe | Teiltreffer, wenn                             |
| ----- | --------------------------------------------- |
| 1     | der Kurztitel mit der Gesetzeseingabe beginnt |
| 2     | der Kurztitel die Gesetzeseingabe enthält     |
| 3     | nur der Langtitel die Gesetzeseingabe enthält |

- Normgeber: Bund vor EU vor Baden-Württemberg; bei `EUV` EU zuerst.
- Gesetzesrangliste: Innerhalb derselben Stufe stehen Importangebote aus der Rangliste in Rangfolge vor den übrigen; zB bei `g` GVG vor GBO. Exakte Treffer (Rang 1 und 2) und die Reihenfolge installierter Treffer bleiben davon unberührt; `gbo` zeigt GBO zuerst.
- Innerhalb eines Gesetzes steht die Hauptnorm vor den Nebennormen, diese in Textreihenfolge.

## Importangebote

| Frage                        | Regel                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wann gibt es Angebote?       | Bei Gesetzeseingabe (`bgb`, `433 bgb`, `e25 dsgvo`) und bei Eingaben, die ein Zahlentitel sein können (`2004/38/EG`). Bei leerer Eingabe und `§` Gesetze der Gesetzesrangliste, solange weniger als 30 installierte Vorschläge bestehen. Bei reiner Normeingabe (`433`, `§ 1`, `229 3`, `e1`) nur ohne jeden installierten Treffer, dann Gesetze der Gesetzesrangliste |
| Woher?                       | Importindex Bund (gesetze-im-internet.de), Baden-Württemberg (landesrecht-bw.de), EU (eur-lex.europa.eu); die Zeile nennt die Quelle                                                                                                                                                                                                                                   |
| Wann ausgeblendet?           | Das Gesetz (gleicher Normgeber und Kurztitel) ist installiert. EU-Durchführungsrechtsakte, außer die Einstellung „Durchführungsrechtsakte in „Gesetz oder Norm öffnen“ anzeigen“ ist an oder der Kurztitel entspricht der gesamten Eingabe                                                                                                                             |
| Wie gefunden?                | Wie installierte Teiltreffer (Stufen oben). EU-Rechtsakte zusätzlich über vollständig eingegebene Alternativnamen (nicht über Namensteile; die Zeile zeigt dann den gefundenen Namen) und aus der CELEX-Nummer abgeleitete Kurztitel. `egstgb` und `stgbeg` finden dasselbe Gesetz, die zweite Schreibweise steht aber in Stufe 3                                      |
| Mit Norm?                    | Importangebote zeigen nie eine Normnummer, weil die Normstruktur erst nach dem Import bekannt ist. Die eingegebene Norm wird mitgenommen: Nach dem Import wird sie aufgelöst und geöffnet; fehlt sie, öffnet das Gesetz ohne Norm mit dem Hinweis, dass die gewünschte Norm nicht gefunden wurde                                                                       |
| Auswahl?                     | Enter oder Klick importiert und öffnet im aktuellen Tab, Strg/⌘+Enter im neuen Tab. Während des Imports ist die Eingabe gesperrt; ein Fehler bleibt bis zur nächsten Eingabe stehen                                                                                                                                                                                    |
| Wann wird der Index geladen? | Nur bei Bedarf: bei Gesetzeseingabe und möglichem Zahlentitel, bei leerer Eingabe mit weniger als 30 installierten Vorschlägen und bei reiner Normeingabe ohne installierten Treffer. Sonst wird er nicht geladen und es kann sofort ausgewählt werden                                                                                                                 |
| Index wird noch geladen?     | „Importangebote werden geladen …“; solange ist keine Auswahl möglich, auch nicht für installierte Treffer. Danach gilt die endgültige Reihenfolge einschließlich exakter Importangebote. Desktop lädt den Index kurz nach dem Start im Hintergrund vor (`useImportindizesBereithalten`)                                                                                |
| Laden fehlgeschlagen?        | „Importangebote konnten nicht geladen werden.“ statt „Kein Treffer“; installierte Treffer und Angebote der erfolgreich geladenen Quellen bleiben wählbar                                                                                                                                                                                                               |

## Mobile

Der Öffnen-Screen nutzt dieselben Vorschlagsregeln (leere Eingabe und `§`, reine Normeingabe, Gesetzesrangliste, Indexbedarf, Auswahlsperre, Fehleranzeige). Abweichungen: Importangebote nur aus dem Index Bund; als aktives Gesetz gilt das zuletzt gezeigte; kein Neuer-Tab und kein Artikelkontext.

## Öffnen-Links

Der [öffentliche Öffnen-Link](adressierungsformat-eingefroren.md#öffentlicher-öffnen-link-additiv) nutzt dieselbe Trefferberechnung, aber ohne aktives Gesetz, ohne Reihenfolge nach zuletzt angezeigt und ohne die Einstellung zu Durchführungsrechtsakten: Normeingaben durchsuchen alle installierten Gesetze in Listenreihenfolge, geöffnet wird der erste Treffer.
