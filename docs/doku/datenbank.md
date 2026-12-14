# LexLata-Datenbank

Diese Übersicht hält die Verantwortlichkeiten, grundlegenden Architekturentscheidungen und ihre Gründe fest. Formate: [Datenbankindex](xml-formate/indizes-und-titel.md#datenbankindex), [Grundbestand](xml-formate/indizes-und-titel.md#grundbestand), [Zeitstempel](xml-formate.md#zeitstempel), [Einstellungen](xml-formate/nutzerdaten.md#einstellungen-export). Cloud-Workflow-Vorlagen: [`scripts/werkzeuge/cloud/datenrepository/`](../../scripts/werkzeuge/cloud/datenrepository/README.md).

## 1. Architektur auf einen Blick

| Bereich                          | Verantwortung                                                                 |
| -------------------------------- | ----------------------------------------------------------------------------- |
| `lexlata/app-private`            | Entwicklung und Planung                                                       |
| `lexlata/app`                    | Öffentlicher Code und stabile Releases                                        |
| `lexlata/gesetze`                | GesetzesXMLs, Importindizes, Datenbankindex, Cloud-Workflows und Laufberichte |
| LexLata-App (Desktop und Mobile) | Lokaler Bestand, Aktualisierung, Direktimport und Nutzerinteraktion           |

Die Datenbank wird unabhängig von App-Releases gepflegt. Die Cloud verwendet pro Lauf einen einheitlichen öffentlichen App-Code-Stand: bei Zeitplanläufen und manuellen Läufen ohne App-Commit den neuesten stabilen App-Release, bei manuellen Läufen mit App-Commit exakt den angegebenen Commit aus `main` von `LexLata/app`. Kein Zugriff auf das private Repository. Tägliche Datenänderungen belasten nicht die App-Entwicklung.

```text
Datenquellen (Bund: Drittquelle QuantLaw als Standard; EU: Originalquelle EUR-Lex)
        │
        ▼
Cloud: Abruf → gemeinsame Gesetzesverarbeitung → Vergleich
        │
        ▼
Datenrepository: fertige XMLs + gemeinsamer Datenbankindex
        │
        ▼
App: Index prüfen → nur benötigte Dateien laden → lokal speichern

Alternativ: App → Originalquelle → gemeinsame Verarbeitung → lokale Speicherung
```

Die App bleibt offline nutzbar und startet ohne Warten auf das Netz. Die Datenbank beschleunigt den Import, ersetzt aber nicht die Möglichkeit des Direktimports.

## 2. Drei verschiedene Verzeichnisse

| Datei                | Inhalt und Zweck                                                                                             | Maßgeblicher Bestand                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| `grundbestand.xml`   | Soll: Welche Gesetze sollen verarbeitet werden?                                                              | App-Repo für Entwicklerläufe und Tests; Datenrepo für das produktive Angebot |
| `datenbankindex.xml` | Ist: Welche Gesetze, EU-Fassungen und Importindizes sind veröffentlicht? Mit Q/N je Angebot.                 | Datenrepo; App speichert letzten gültigen Stand                              |
| Importindizes        | Quellenverzeichnisse: Was lässt sich wie aus Originalquellen importieren? Auch Grundlage für Verweistagging. | Je Normgeber ein Index; Cloud und App verwenden ihre gültigen Bestände       |

- Beide Grundbestände werden nach der initialen Kopie unabhängig gepflegt. Kein App-Release für Änderungen des Datenbankangebots nötig.
- Soll und Ist bleiben getrennt, da ein Abruf scheitern kann. Gesetze außerhalb des Grundbestands bleiben direkt importierbar.
- Ein gemeinsamer Datenbankindex im XML-Format; Leser und Schreiber im [Datenbankvertrag](../../src/lib/import/intern/datenbankvertrag/datenbankvertrag.index.ts). Kein zusätzliches JSON-Verzeichnis.

## 3. Gemeinsame Codebasis

Fachlicher Einstieg: [`src/lib/import/`](../../src/lib/import/). Cloud-Abläufe: [`src/lib/import/cloud/`](../../src/lib/import/cloud/cloud.index.ts). App-Datenbankzugriff: [`intern/datenbankzugriff/`](../../src/lib/import/intern/datenbankzugriff/). Aktualisierungsabläufe: [`gesetzesimport/aktualisierung/`](../../src/lib/import/gesetzesimport/aktualisierung/), Erstimport mit Datenbankvorrang: [`datenbankErstimport.ts`](../../src/lib/import/gesetzesimport/quellenimport/datenbankErstimport.ts), Auslösung in der App: [`useHintergrundAktualisierung.ts`](../../src/hooks/useHintergrundAktualisierung.ts).

| Gemeinsam                                                                     | Plattformspezifisch                                                       |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Quellenwahl und fachliche Abrufregeln, Konvertierung, XML-Erzeugung           | Technische Netz- und Dateizugriffe (Tauri / Node)                         |
| Satzaufteilung, Verweistagging, Inhaltsvergleich, fachliche Zeitstempelregeln | BW-Browsersteuerung (WebView / Playwright)                                |
| App-Fachlogik, Steuerung und UI-Inhalte für Desktop/Mobile                    | App-Speicherabschluss und Ereignisse / Cloud-Staging und Veröffentlichung |

**Grenzen der Wiederverwendung:** Bestehende Module nutzen, kleine Schnittstellen nur an tatsächlich unterschiedlichen technischen Grenzen. Kein universelles Plattforminterface, kein zusätzliches Sammelmodul allein wegen mehrerer Aufrufer.

Verweistagging hängt von allgemeinen Regeln, Importindizes und mitgelieferten Verweisaliasen ab – nicht von installierten Gesetzen oder der Importreihenfolge. Unterschiedliche Index- oder App-Stände können unterschiedliche Ergebnisse liefern. Keine erzwungene Synchronisierung vor dem Import; Offline-Nutzung und unabhängige Verarbeitung haben Vorrang.

## 4. Aktualität und Zeitstempel

| Feld                 | Bedeutung                                                                        | Wofür benötigt?                                                                    |
| -------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Q – `quellabrufzeit` | Beginn des letzten erfolgreichen Originalquellenabrufs, der den Inhalt bestätigt | Jüngere Quellenbeobachtung erkennen; Direktabrufe vermeiden, wenn kürzlich geprüft |
| N – `letzteNeuerung` | Beginn des Abrufs, bei dem eine inhaltliche Neuerung festgestellt wurde          | Unveränderten Inhalt ohne erneuten Dateidownload erkennen                          |
| EU-Stichtag          | Datum der Konsolidierung                                                         | Fachlichen Fassungsstand beurteilen; unabhängig von Q/N                            |

Q und N sind keine amtlichen Fassungsdaten. Ein Download aus der Datenbank bestätigt keinen neuen Originalquellenabruf. Bei QuantLaw gilt der bestätigte Archivierungsbeginn als Q (siehe [Bundesquellen](#bundesquellen-der-cloud-und-quantlaw-archiv)). Bei unverändertem Direktabruf wird nur Q erhöht, bei Änderung Q und N. Cloud-Dateien tragen N, die zugehörige bestätigte Q steht im Datenbankindex. Eine Q in der Zukunft gilt nicht als aktuell. Bleibt eine Prüfung ohne geeignetes Angebot (fehlende oder ältere Fassung, Fassungsblockade), endet sie ohne Übernahme (`keineUebernahme`): kein Fehler, aber auch keine neue Q/N und keine Bestätigung als unverändert.

### Abgleich bei gleicher geeigneter Fassungsart

| Datenbank-Q              | Datenbank-N gegenüber lokalem N      | Aktion                                                         |
| ------------------------ | ------------------------------------ | -------------------------------------------------------------- |
| Älter oder gleich        | Beliebig                             | Lokalen Stand behalten                                         |
| Neuer                    | Gleich und gültig                    | Nur Q angleichen, keine Datei laden                            |
| Neuer                    | Unterschiedlich oder lokal unbekannt | Datei laden, validieren und Inhalt vergleichen                 |
| Lokal unbekannt/ungültig | Beliebig                             | Datei laden und vergleichen (bei Gesetzen zuvor Schutz prüfen) |

Bei bestätigter Inhaltsgleichheit nach Download beide Zeitstempel an die Datenbank angleichen. So entfallen spätere unnötige Downloads bei unabhängig festgestellten identischen Inhalten. Bei tatsächlicher Änderung neuen Inhalt übernehmen. Jüngere Q bedeutet jüngere Quellenbeobachtung, nicht zwingend rechtlich jüngere Fassung. Keine Hashes oder zusätzlichen Versionskennungen; gleiches N bei unterschiedlichem Inhalt ist ein bewusst akzeptiertes Restrisiko. Ungültige DB-Metadaten werden nicht übernommen. Reine Q/N-Änderungen schreibt ein nativer Metadatenbefehl, der Inhaltsänderungen abweist.

### Gesetzesbestand und Importindizes

|           | Gesetze                                                                                     | Importindizes                                                                                 |
| --------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Schutz    | Beide Zeitstempelelemente fehlen tatsächlich: Schutz vor Automatik und Sammelaktualisierung | Kein Schutz; fehlende/ungültige Q/N führen zum Ersatz durch gültigen Standard bzw. DB-Angebot |
| Aufhebung | Erfolgreiche ausdrückliche Einzelaktualisierung                                             | Nicht erforderlich                                                                            |
| Herkunft  | `importweg` ändert sich nur bei neuem/geändertem Inhalt                                     | Attribut an N: `standard`, `nutzer`, `datenbank`; letzter erfolgreicher Übernahme-/Prüfweg    |

Kein eigenes Schutzfeld für den seltenen historischen Sonderfall. Ändert ein anderer Schreibweg einen Importindex während des Datenbankabgleichs, gewinnt dieser Stand; die Datenbankprüfung folgt beim nächsten Abgleich.

## 5. Wann aktualisiert die App?

| Vorgang                           | Standard bzw. Auslöser        | Weg                                                                                                    |
| --------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| Automatische DB-Aktualisierung    | Alle 6 Stunden                | Ein Indexabruf; Gesetze und drei Importindizes nur bei Bedarf laden                                    |
| Automatische Direktaktualisierung | Wöchentlich                   | Originalquellen, nur fällige ungeschützte Gesetze                                                      |
| Einzelaktualisierung              | Manuell                       | Immer Originalquelle                                                                                   |
| Sammelaktualisierung              | Manuell                       | DB bevorzugt, ausdrücklich abwählbar; direkt nur für im DB-Index fehlende Gesetze                      |
| Importindex-Overlay               | Manuell                       | Ausschließlich Originalquellen, auch je Normgeber                                                      |
| Erstimport                        | Gesetz noch nicht installiert | DB zuerst, wenn das bestgeeignete Angebot Q bis einschließlich 7 Tage hat, sonst Originalquelle zuerst |
| Gezielte Prüfung                  | Nach Datei-Import             | Neue und ersetzte ungeschützte Gesetze mit alter Q; DB zuerst, ohne Importindizes                      |

Beim Erstimport ist bei Quellenfehler der jeweils andere Weg möglich; nach gescheitertem Direktabruf mit Rückfallhinweis. Nach dem Direktweg ersetzt ein nach der EU-Fassungsrangfolge (Abschnitt 6) besseres DB-Angebot unabhängig von Q eine schlechtere Direktfassung; jedes Angebot wird je Vorgang höchstens einmal versucht. Bestands-, Sperr- und Speicherfehler lösen keinen weiteren Quellenversuch aus. Bei der Aktualisierung eines Gesetzes gibt es keinen Rückfall zwischen Datenbank und Originalquelle. Einzige Ausnahme: Die manuelle Sammelaktualisierung mit Datenbankwahl prüft ein im Index vollständig fehlendes Gesetz (Normgeber und Kurztitel) direkt; ist es im Index vorhanden, aber ohne geeignete Fassung, endet die Prüfung ohne Übernahme und ohne Direktabruf. Der automatische DB-Lauf ruft nie direkt ab. Beim Sammellauf kein automatischer Massendirektabruf wegen gescheitertem DB-Indexabruf. Die vollständig abgeschaltete DB wird weder abgerufen noch aus dem Cache verwendet. Keine Netzabfrage allein beim Öffnen eines Overlays.

### Einstellungen

In der Kategorie „Werkzeuge“, Untergruppe „Gesetze“ ([`GesetzeAktualisierungAbschnitt.tsx`](../../src/components/einstellungsinhalte/GesetzeAktualisierungAbschnitt.tsx)), auf Desktop und Mobile gleich:

| Einstellung                         | Werte (Standard fett)                                       |
| ----------------------------------- | ----------------------------------------------------------- |
| `datenbankVerwenden`                | **an**, aus – aus schließt jede Datenbanknutzung aus        |
| `datenbankAktualisierungsintervall` | Nie, Stündlich, **Alle 6 Stunden**, Täglich, Wöchentlich    |
| `direktAktualisierungsintervall`    | Nie, Täglich, **Wöchentlich**, Alle zwei Wochen (Direktweg) |

Bei abgeschalteter Datenbank bleibt deren Intervall gespeichert und das Dropdown gesperrt. Abschalten während eines Vorgangs bricht ihn ohne Meldung und ohne Fortschreibung ab. Die Einstellungsoberfläche warnt bei Kombinationen, in denen Gesetze selten oder gar nicht automatisch aktualisiert werden.

### Warum zwei globale Intervalle?

- Genau zwei persistente Betriebszeitpunkte: letzter ausreichend erfolgreicher automatischer DB- und Direktlauf (localStorage `lexlata.betrieb.automatischeLaeufe`, nicht Teil der Einstellungen). Kein separater Indexabrufzeitpunkt; die Aktualität eines Angebots ergibt sich aus seiner Q. Manuelle und gezielte Läufe verschieben die Termine nicht.
- Ein fälliger Direktlauf betrachtet Gesetze mit Q älter als `min(Direktintervall/2, 72 Stunden)` oder unbekannter/ungültiger Q. Damit bleibt die Originalquelle ein unabhängiger Aktualisierungsweg, ohne kürzlich bestätigte Gesetze unnötig abzurufen.
- Bei beiden fälligen Wegen zuerst DB, dann lokale Q neu bewerten. Ein DB-Ausfall löst keinen zusätzlichen Direktlauf aus.
- Importindizes werden im selben DB-Lauf je Normgeber unabhängig geprüft; keine dritte Automatik und keine zusätzliche Einstellung. Ein Dateifehler blockiert die anderen Angebote nicht.
- Jedes geeignete Fenster kann einen Lauf anstoßen; eine native appweite Sperre verhindert parallele Voll-Läufe. Fachliche Logik bleibt in TypeScript. Mobile prüft zusätzlich bei Rückkehr in den Vordergrund.
- Schließt sich das ausführende Fenster, endet der Lauf sicher. Bereits gespeicherte Ergebnisse bleiben erhalten; ein anderes Fenster kann beim nächsten Fälligkeitstest neu beginnen. Kein unsichtbarer Weiterbetrieb oder eigener Hintergrunddienst.
- Vollerfolg, Teilfehler und erfolgreicher Lauf ohne Kandidaten verschieben den regulären Termin; Totalausfall und Abbruch nicht. Nächste stündliche Prüfung ermöglicht einen erneuten Versuch, ohne individuelle Versuchshistorie.

## 6. EU-Fassungen

| Angebot                           | Inhalt                                                                                          |
| --------------------------------- | ----------------------------------------------------------------------------------------------- |
| Original                          | Ursprünglicher Rechtsakt                                                                        |
| Konsolidiert                      | Konsolidierter Rechtsakt, wie aus der Quelle verfügbar                                          |
| Konsolidiert mit Erwägungsgründen | Konsolidierung mit vollständigen erforderlichen Erwägungsgründen, ggf. aus Originaltext ergänzt |

Die Cloud liefert fertige Fassungen an jeweils festen Pfaden. Die App muss keine Quellenkomponenten kombinieren oder deren Zeitstempel zusammenführen. Keine EU-Fassungsaliase oder Pfadindirektion. Enthält die reine Konsolidierung bereits die erforderlichen Erwägungsgründe, wird derselbe erzeugte Inhalt für beide festen Pfade verwendet, ohne zusätzlichen Quellenabruf oder zweite Konvertierung.

| Situation                                                                 | Verhalten                                                                                                             |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Originalabruf scheitert, reine Konsolidierung gelingt                     | Reine Konsolidierung aktualisieren; erforderliche, nicht bestätigte Kombination samt alten Q/N erhalten               |
| Gewünschte Fassungsart bereits installiert                                | Diese Fassungsart prüfen; ist ihr Angebot nicht nutzbar, das der installierten Art; keine ungefragte Verschlechterung |
| Andere Fassungsart installiert                                            | Gewünschte Fassung bevorzugen; wenn nicht verfügbar oder technisch nicht beschaffbar, installierte Fassungsart prüfen |
| Installierte Fassungsart unbekannt                                        | Nur die gewünschte Fassung; keine Ersatzwahl, kein Blockadehinweis                                                    |
| Erstimport, Wunschfassung nicht verfügbar                                 | Rückfall nach Erstimport-Rangfolge auf beiden Wegen, da kein vorhandener Inhalt verloren geht                         |
| Neuere reine Konsolidierung, gewünschte Kombination fehlt                 | Altstand nicht verschlechtern; Hinweis auf Fassungsblockade                                                           |
| Originaltext installiert, Kombination gewünscht, nur reine Konsolidierung | Originaltext regulär prüfen; Hinweis auf Fassungsblockade (ohne Datumsvergleich)                                      |

Bei der Aktualisierung wird nie eine dritte Fassungsart gewählt. Technische Beschaffungsfehler der Wunschfassung (Netz, Download, Format, Ergänzung) erlauben die Prüfung der installierten Fassungsart; ein Fehler wird nur gemeldet, wenn auch diese nicht geprüft werden kann. Abbruch, fehlende Freigabe und Speicherfehler lösen keinen weiteren Versuch aus. Auf dem Direktweg wird jede Quelle je Vorgang höchstens einmal abgerufen, bereits geladene Archive werden wiederverwendet ([`euAktualisierung.ts`](../../src/lib/import/intern/eu/euAktualisierung.ts)). Ohne geeignetes Angebot endet die Prüfung ohne Übernahme statt mit Fehler.

Der Erstimport wählt dagegen nach einer festen Rangfolge mit dritter Ersatzfassung (`erstimportRangfolge` in [`euFassungswahl.ts`](../../src/lib/domain/gesetz/euFassungswahl.ts)); der Fassungswunsch wird je Vorgang einmal bestimmt. Im Datenbankweg zählt nur die Fassungsart des Index, da er keine Herkunft der Erwägungsgründe angibt. Ein Fassungshinweis erscheint nur, wenn eine bessere Fassung belegt nicht beschaffbar war (bekannte, nicht ladbare Konsolidierung, technisch gescheiterte Ergänzung, nicht ladbares DB-Angebot); bloße Abweichung vom Wunsch oder reguläre Nichtverfügbarkeit genügen nicht.

In der Cloud ist bei fehlendem Original eine darauf angewiesene Kombination ebenfalls `nicht-verfuegbar`, bei einem Abruf- oder Verarbeitungsfehler dagegen `fehler`. Für App und Cloud gilt dieselbe Regel ([`erwaegungsgruendeEU.ts`](../../src/lib/import/intern/eu/erwaegungsgruendeEU.ts)): Ist das Original lesbar und enthält es einen Haupttext mit Artikeln, aber keine `CONSID` in der Präambel (z. B. AEUV, EUV), enthält es nachweislich keine Erwägungsgründe; die Kombination ist regulär nicht verfügbar (Cloud `nicht-verfuegbar`, App ohne Hinweis mit reiner Konsolidierung). Ein nicht lesbares Original oder eines ohne Haupttext mit Artikeln ist ein Fehler. Bewusst akzeptiert: Anders ausgezeichnete Erwägungsgründe blieben unbemerkt. In allen Fällen bleiben vorhandene Angebote samt Q/N erhalten.

Keine künstliche Konsolidierung oder Ergänzung aus unbestätigten Altbeständen. Keine parallelen lokalen Fassungen derselben Gesetzesreferenz. Fachlicher Stichtag und tatsächliche Fassungsbeschaffenheit bleiben von Q/N getrennt. Die Wahl und die Hinweistexte (`fassungsblockadeHinweis`) liegen in [`euFassungswahl.ts`](../../src/lib/domain/gesetz/euFassungswahl.ts) gemeinsam für Datenbank- und Direktweg.

**Fassungsblockade:** Nur beim Wunsch nach konsolidierter Fassung mit Erwägungsgründen. Bei installierter Kombination muss die reine Konsolidierung nachweislich neuer sein als der installierte bzw. übernommene Stand; bei installiertem Originaltext genügt eine verfügbare reine Konsolidierung mit Stichtag, sofern keine Kombination angeboten wird. Beleg ist auf dem Datenbankweg das Indexangebot, auf dem Direktweg eine tatsächlich beschaffte Konsolidierung. Kein Hinweis, wenn der Stand übernommen oder bestätigt wird. Der Hinweis wird nach dem tatsächlichen Abschluss gebildet und ist kein Aktualisierungsfehler.

**Meldungen:** Im DB-Hintergrundlauf alte und neue gültige Indexstände vergleichen. Nur neu erkennbare Blockade bzw. neuer betroffener Konsolidierungsstand melden, nicht bloß neue Q. Direktprüfungen und manuelle Prüfungen melden eine Blockade jeweils erneut. Keine eigene Meldungshistorie und keine lückenlose Meldungsgarantie (z. B. bei einer zwischenzeitlich geänderten Präferenz). Aus dem DB-Angebot nicht auf aktuelle Verfügbarkeit bei EUR-Lex schließen.

**Indexformat:** Je Angebot ein Attribut `fassung` mit einem der drei vorhandenen Werte und bei Konsolidierungen `stichtag`, dazu Q/N. Der Fassungswunsch stammt allein aus der Einstellung `euFassung`. Der GesetzesXML-Fassungsvertrag bleibt unverändert.

## 7. Cloud und Veröffentlichung

| Workflow          | Rhythmus                        | Verantwortung                                                                                                 |
| ----------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Gesetzespflege    | Täglich                         | Ein Runner, ein Node-Prozess, begrenzte nebenläufige Abrufe (Bund 5, BW 2, EU 3), gemeinsame Veröffentlichung |
| Importindexpflege | Bund täglich, BW/EU wöchentlich | Unabhängige Quellenpflege und Veröffentlichung der Importindizes                                              |

Die [Cloud-Konfiguration](../../src/lib/import/cloud/cloudKonfiguration.ts) bestimmt die aktiven Normgeber für Abruf, Integration und Publikation. Landesrecht ist standardmäßig deaktiviert; der Grundbestand bleibt vollständig. Deaktivierte Bestandsdaten erfordern eine kontrollierte Bereinigung oder Neuinitialisierung. Die App bleibt davon unberührt.

Zeitpläne der Vorlagen: 02:17 und 08:43 UTC, wöchentliche Pflege sonntags; aktiv erst mit der Repository-Variable `LEXLATA_ZEITPLAENE`. Beide Workflows laufen vollständig nacheinander, teilen einen Datenbankindex, committen aber unabhängig. Kein eigener Sperrdienst und keine intelligente Merge-Logik. Ein fachlicher Fehlschlag blockiert nicht den jeweils anderen Workflow; gemeinsame strukturelle Fehler können beide blockieren.

- Freigegebene Dateien, zugehörigen Index und Laufbericht gemeinsam committen. Höchstens ein Prüf-PR je Lauf für auffällige, ansonsten gültige Änderungen einschließlich passender Indexeinträge. Die Freigabe ist ein normaler Fast-forward-Push des geprüften Commits; sie gelingt nur, solange dessen Basis noch dem aktuellen `main` entspricht – auch ein zwischenzeitlicher reiner Berichtcommit verhindert sie. Alte PRs manuell schließen, bei Bedarf neuen Lauf starten.
- Erstfreigabe: Solange die Gesetze eines Normgebers noch nicht im Datenbankindex stehen, gelangen sie nur über den Prüf-PR in den Bestand; für Importindizes gilt das je Index.
- Bei Teilfehlern letzten bestätigten Stand einschließlich Q/N für die betroffenen Dateien erhalten. Alle übrigen gültigen und unauffälligen Ergebnisse veröffentlichen, unabhängig von der Anzahl fehlgeschlagener Abrufe.
- Bei zwischenzeitlich geänderter Repository-Basis veraltete Datenänderungen verwerfen; kein Force-Push. Nächster regulärer Lauf verwendet neue Basis.
- Git-Historie archiviert frühere Fassungen; keine zusätzlichen Archivordner.
- App nutzt einen validierten Indexsnapshot pro Vorgang. Zeitgleiche Indexabrufe teilen flüchtig das Ergebnis, ohne zusätzlichen persistenten Zustand. Heruntergeladene Dateien auf Identität, Fassung und N prüfen; bei neuerer Datei den Index höchstens einmal für den betroffenen Download erneut abrufen. Passt er weiterhin nicht, keine Übernahme. Gültigen lokalen Altbestand bei Fehler erhalten.
- Gesetzesvorgangssperre vor Bestandsprüfung und Abruf erwerben und bis zum Speicherabschluss halten. Bestand einschließlich Schutz und Fassungswahl erst unter der Sperre beurteilen. Ist die Sperre belegt, endet der Abgleich dieses Gesetzes sofort als „beschäftigt“, ohne Warten und ohne doppelten Download.

### Bundes-Importindex aus dem amtlichen Inhaltsverzeichnis

App und Cloud erstellen den Bundes-Importindex mit demselben Kern ([`bundImportindexKern.ts`](../../src/lib/import/intern/importindex-erstellung/bundImportindexKern.ts)) aus dem amtlichen XML-Inhaltsverzeichnis: Die App und die Cloud-Alternative `gesetze-im-internet` laden `https://www.gesetze-im-internet.de/gii-toc.xml` einmal (Q ist der Beginn dieses Abrufs); der Cloud-Standard `quantlaw` verwendet das unverändert archivierte `data/toc.xml` des geöffneten Archivstands (Q ist der bestätigte Archivierungsbeginn). Das Inhaltsverzeichnis liefert Abrufkennungen (aus geprüften `link`-Angaben) und Langtitel, aber keine Kurztitel.

- **Kurztitel:** Der validierte bisherige Importindex ist das einzige Gedächtnis. Bei gleicher Abrufkennung und gleichem normalisiertem Langtitel wird der gespeicherte Kurztitel samt bestehender Originalkennzeichnung (`kurztitelOriginal`) ohne Abruf und ohne erneute Korrektur übernommen, auch nach manueller Änderung; eine reine Abkürzungsänderung der Quelle führt deshalb nicht zur Umbenennung. Bei neuer Abrufkennung, geändertem Langtitel oder mehreren bisherigen Einträgen wird das Original gelesen – amtlich als Original-ZIP, bei QuantLaw lokal aus `data/items/<Abrufkennung>/` mit derselben Dateiidentitätsprüfung wie bei der Gesetzespflege (höchstens zwei gleichzeitig; keine einzelnen Netzabrufe) und der Kurztitel aus der Kopf-Norm bestimmt: `amtabk`, sonst `jurabk`, sonst `kurzue`, sonst der Langtitel – Letzteres nur nach erfolgreicher Identitätsprüfung des Originals (`langue` gegen Langtitel, Fußnotenmarker berücksichtigt). Nur ein so neu bestimmter Kurztitel durchläuft die Korrektur `ZPOEG` → `EGZPO`; Sortierung und Duplikatmarkierung gelten für alle Einträge unverändert. Die Zahl der Originalzugriffe entspricht der Zahl neuer oder geänderter Zuordnungen; aus gleichem Inhaltsverzeichnis, gleichem Altindex und gleichen benötigten Originalen entsteht bei beiden Datenquellen derselbe fachliche Inhalt; beim ersten Lauf nach dem früheren HTML-Weg können abweichende Langtitel zusätzliche Abrufe auslösen. Unterschiedliche Ausgangsindizes oder Quellstände können unterschiedliche Ergebnisse ergeben.
- **Fehler:** Ein ungültiges Inhaltsverzeichnis (leer, falsche Struktur einschließlich zusätzlicher Elemente, verschachtelter Elemente in `title`/`link` oder Text auf Strukturebene, unsicherer Link, widersprüchliche Titel zu einer Kennung) oder ein fehlendes, defektes bzw. nicht eindeutiges Original für einen neu zu bestimmenden Kurztitel verhindert den gesamten neuen Index und seine Q/N-Fortschreibung. Die übrigen benötigten Originale werden dennoch ausgewertet; App-Banner und Laufbericht nennen je Zuordnung Abrufkennung, Langtitel, Anlass (`neu`, `geaendert`, `mehrdeutig`), Fehlerart und gegebenenfalls HTTP-Status. Ein fehlendes Original für eine unverändert übernommene Zuordnung ist kein Fehler. Bei QuantLaw kommen die Fehlerarten `fehlt` (Original fehlt bzw. steht in `not_found.txt`), `mehrdeutig`, `unsicher` und `groesse` (Original über der Dateigrößengrenze) hinzu. Ist der Quellenstand älter als der bestätigte bzw. mitgelieferte Importindex, ergibt sich der Importindex-Fehler `aeltererQuellenstand` ohne neuen Indexvorschlag und ohne Q/N-Fortschreibung; ein bereits bestätigter Archivnachweis bleibt im Herkunftsnachweis erhalten.
- **Grundbestand (nur Cloud):** Vor dem Staging muss jeder Bundestitel des Grundbestands im Kandidaten weiterhin genau eine gültige Abrufkennung haben. Sonst bleibt der bisherige Index einschließlich Q/N erhalten und der Bericht nennt Kurztitel, bisherige und neue Zuordnungen (`grundbestand`). Eine reine Langtiteländerung ist kein Konflikt.

### Bundesquellen der Cloud und QuantLaw-Archiv

Die Cloud bezieht Bundesrecht über einen kleinen Quellenvertrag ([`bundQuelle.ts`](../../src/lib/import/cloud/bund-quelle/bundQuelle.ts), Submodul `bund-quelle`) mit zwei Operationen – Importindexerstellung über den gemeinsamen TOC-Kern und Original-XML je Abrufkennung – sowie Öffnen und Aufräumen je Lauf. Die Datenquelle wählt allein die Cloud-Konfiguration (`gesetze-im-internet` oder `quantlaw`); kein automatischer Fallback. Originalquelle bleibt Gesetze im Internet; QuantLaw ist ein Archiv dieser Quelle. App-Direktweg, individueller Gesetzesimport und der lokale Einzelgesetz-Dateiweg (`cloudaktualisierung:fixture`) sind unverändert.

- **Standard:** `quantlaw` für Gesetzes- und Importindexpflege, in beiden Workflows und Einzelläufen; `gesetze-im-internet` bleibt ausdrücklich auswählbar (bestehender ZIP-Download, Q je Gesetz unmittelbar vor dem Abruf, bzw. amtliches Inhaltsverzeichnis). Index und Gesetze stammen aus dem jeweils in ihrem Lauf geöffneten Archivcommit. Der App-Direktweg bleibt amtlich.
- **Archivbezug:** Je Bundeslauf genau ein flacher Checkout des Branches `data` von [QuantLaw/gesetze-im-internet](https://github.com/QuantLaw/gesetze-im-internet) in ein temporäres Verzeichnis, ohne Historie, Hooks, Nutzer-/Systemkonfiguration, Zugangsdaten oder fremde Skripte; begrenzte Laufzeit und Dateigröße, nur reguläre Dateien unterhalb von `data/`, keine Symlinks. Das Verzeichnis wird auch bei Fehler und Abbruch entfernt. Gelesen werden `data/toc.xml` (mit dem gemeinsamen TOC-Kern geprüft), `data/not_found.txt`, `data/log.md` und `data/items/<Abrufkennung>/`.
- **Vertrauensgrenze:** QuantLaw gilt als vertrauenswürdiges wissenschaftlich gepflegtes Archiv. Geprüft werden nur Identität, Format, Pfad und Zeit gegen versehentliche Inkonsistenzen; keine Signaturen und keine parallelen amtlichen Kontrollabrufe. Je Gesetz muss die Abrufkennung im Archiv-TOC stehen und nicht in `not_found.txt`; im Verzeichnis muss genau eine reguläre XML-Datei `<doknr>.xml` liegen, deren Kopf-Norm zur `doknr` passt und deren Langbezeichnung (Fußnotenmarker beachtet) zum TOC-Titel passt. Bei gleichem normalisiertem Langtitel in Importindex und TOC gilt der Index-Kurztitel (auch ein manuell ergänzter oder weitergeführter) als zulässig; sonst muss er sich nach Priorität und Korrektur aus den Original-Metadaten ergeben. Erst danach wird der Kurztitel übernommen. Ältere Archivstände werden nicht ergänzend herangezogen.
- **Q und Prüfzeit:** Q aller Gesetze eines QuantLaw-Laufs ist der bestätigte Archivierungsbeginn: Letzter Eintrag in `log.md`, Commit-Nachricht `scrape <Zeit>` und lokale Darstellung des Git-Autordatums müssen übereinstimmen; UTC ergibt sich aus dem Offset des Commits, nicht aus der Zeitzone des Runners. Das Committerdatum darf nicht vor dem Autordatum und nicht in der Zukunft liegen; der Archivstand darf höchstens 72 Stunden alt sein. Derselbe Commit erhöht Q nicht; ein gegenüber dem bestätigten Altstand älterer Stand wird je Gesetz abgelehnt. QuantLaw ist Drittquelle; die Originalherkunft in Gesetzesinfos und GesetzesXML bleibt „Gesetze im Internet“, die gewählte Datenquelle erscheint nur im Herkunftsnachweis des Laufs. N folgt der bestehenden Regel. Bestandsprüfung, Serialisierung und Verarbeitungszeit verwenden die tatsächliche Prüfzeit, sodass ein älteres gültiges Bundes-Q neben neueren Ständen anderer Normgeber zulässig ist.
- **Herkunftsnachweis:** Jeder Bundeslauf (Gesetze und Importindex) führt in `ergebnisse.json` und im dauerhaften Laufbericht (`normgeber.de-bund.herkunft`) die Datenquelle (Feld `datenquelle`) und einen Status: `ausgewaehlt`, `bestaetigt` (QuantLaw mit Archivcommit und Archivierungsbeginn) oder `quellenfehler` (Art `git`, `archiv`, `zeit` oder `toc` mit fester Beschreibung; nach bestätigter Zeit samt Archivnachweis). Das Staging-Lesen lehnt fehlende oder ungültige Nachweise, QuantLaw-Erfolge ohne bestätigtes Archiv oder mit abweichendem Q sowie Erfolge nach Quellenfehler ab. Der Archivcommit ist vom App- und Basiscommit getrennt.
- **Fehlerverhalten:** Scheitert das Öffnen der Quelle, erhalten alle vorgesehenen Bundesgesetze bzw. der Bundes-Importindex ein Fehlerergebnis (`quellenoeffnung` bei Gesetzen, `quelle` beim Importindex); das Staging bleibt formal vollständig ohne neue Angebote, Q/N bleiben unverändert. Gesetzbezogene Archivfehler werden strukturiert als `archivfehler` (Art und Abrufkennung) gespeichert und erscheinen unabhängig vom Meldungstext als `quellarchiv`. Ein reiner Bundesquellenfehler hindert den EU-Lauf nicht. Strukturelle Staging-, Schreib-, Schema- oder Publikationsfehler und Benutzerabbruch bleiben strukturelle Fehler und sperren die Publikation wie bisher. Workflow und Einzelläufe verwenden denselben Abschluss- und Fehlervertrag.

### Plausibilität und Betreiberinformation

| Prüfung                                                                                                                                                 | Folge bei Auffälligkeit                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Gesetz/Fassung: Zeichenlängenabweichung >30 % oder exakte Satzüberlappung <70 %                                                                         | Nur betroffenes Ergebnis zur Prüfung zurückhalten                       |
| Importindex: Anzahlabweichung >10 % oder Eintragsüberlappung <70 %, BW zusätzlich >10 % neu als möglicherweise entfernt markierte Einträge, Leer-Schutz | Betroffenen Index zurückhalten                                          |
| Viele fehlgeschlagene Abrufe                                                                                                                            | Erfolgreiche unauffällige Ergebnisse veröffentlichen; Fehler im Bericht |
| Strukturell inkonsistenter Datenbestand                                                                                                                 | Datenveröffentlichung abbrechen                                         |

Die Plausibilitätsfilter erkennen grobe Inhaltsfehler, garantieren aber keine fachliche Richtigkeit. Die Satzüberlappung zählt übereinstimmende Vorkommen, geteilt durch die größere Satzanzahl. Kein unscharfer Vergleich und keine Erfolgsquoten- oder Vorlaufprüfung.

| Betreiberbedarf          | Lösung                                                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Benachrichtigung je Lauf | Normale GitHub-E-Mail bei Erfolg und Fehler; keine eigene Mailintegration                                   |
| Langfristige Statistik   | Dauerhafte JSON-Laufberichte mit Mengen, Fehlern, Änderungen und Dauer je Normgeber sowie Einzelergebnissen |
| Manuelle Freigabe        | Einfacher Prüf-PR nur auf unveränderter aktueller Basis; keine automatische Verwaltung alter PRs            |
| Laufzeitoptimierung      | Zunächst messen; weitere Runner oder Worker nur bei nachgewiesenem Bedarf                                   |

Laufberichte sind ausschließlich Betriebsnachweise, keine Eingabe späterer Läufe. Fehlende frühere Berichte blockieren nichts. Bericht auch bei Teil-/Totalausfall soweit technisch möglich; vor dem Start des Node-Ablaufs stehen nur die Actions-Protokolle zur Verfügung.

Entwicklung und lokale Abnahme erfolgen im normalen App-Repository ohne GitHub oder andere bestehende Repositories. Externe Einrichtung, Live-/Betriebsabnahme und Aktivierung liegen beim Betreiber.
