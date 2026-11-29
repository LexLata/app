---
name: mod
description: Architekturregeln und -begriffe für Module. Lesen vor Planung, Prüfung oder Änderung von Modulzuschnitt, Ordnerstruktur, Interfaces oder Importen über Modulgrenzen.
---

# Module

- Grundsatz: „small interface hiding significant complexity“
- Modul = Ordner mit einem Interface `<ordner>.index.ts`
- Name = vom Interface exportierter Bezeichner (Funktion, Konstante, Typ, Komponente)
- Weiterreichen = ein Interface bietet einen Namen an, der in einer anderen Datei festgelegt ist
- Messgrößen je Interface (Namen, Aufrufer, weitergereichte Anteile, Ausnahmen): `npm run modulauswertung -- <ordner>`

## Zuschnitt von Modulen

- Nach Verantwortung:
  - Modulgrenzen folgen einer gemeinsamen Verantwortung und dem verborgenen Wissen – nicht der bisherigen Ordnerstruktur, der Dateizahl oder der Größe.
  - Der Ordnername sagt, wofür das Modul zuständig ist; Sammelnamen wie `gemeinsam`, `utils` oder `helpers` deuten auf einen noch nicht gefundenen Zuschnitt.
  - Zustände, Nebenwirkungen, notwendige Aufrufreihenfolgen sowie relevante Parallelitäts-, Abbruch- und Teilfehlerregeln sollen einen klaren Verantwortlichen haben.
  - Ein Dateiformat hat genau einen Besitzer, der es liest und schreibt.
- Interface
  - bewusst entworfene Grenze statt Sammeldatei vorhandener Exporte
  - Breite ist zulässig, solange sie einer Verantwortung dient; mehrere voneinander unabhängige Aufrufergruppen sprechen für mehrere Module.
- Module vertiefen – Hinweise auf Logik, die ins Modul gehört:
  - Aufrufer ruft mehrere Hilfsfunktionen hintereinander auf oder setzt Zwischenergebnisse selbst zusammen.
  - Aufrufer kennt Speicherdetails (Schlüssel, Dateinamen, Serialisierung, Änderungsmeldung).
- Ladeverhalten: Ein Interface zieht beim Laden keine unabhängigen Bereiche mit. Was erst bei Bedarf gebraucht wird, lädt eine Implementierungsdatei des Moduls nach; das Interface reicht sie weiter.

## Formale Regeln

- Alle Dateien eines Moduls liegen in `<pfad>/<modul>/` mit genau einem Interface `<modul>.index.ts`. Unmittelbare Unterordner von `<fachbereich>/intern/` sind automatisch Module; alle übrigen Modulordner stehen in `scripts/pruefungen/architektur/module/modulgrenzen.cjs` unter `EXTERNE_MODULE`. Code außerhalb erreicht nur das Interface.
- Interface: Signatur und kurze JSDoc-Kommentare machen aus Sicht der Aufrufer eindeutig: Zweck, gültige Eingaben, Ergebnis, Nebenwirkungen und Fehlerverhalten.
- Ausnahmen nur nach vorheriger Abstimmung mit dem Nutzer:
  - Direktimport-Ausnahme = begründete Einzelkante an einer Modulgrenze vorbei (`DIREKTIMPORTE` in `scripts/pruefungen/architektur/module/modulgrenzen.cjs`)
  - Attrappen-Ausnahme = Submodul, dessen Interface Tests von überall durch eine Attrappe (`vi.mock` u. ä.) ersetzen dürfen; gewöhnliche Importe laufen weiter über das umgebende Modul (`attrappeVonAussen` am Moduleintrag in `modulgrenzen.cjs`)
  - Testzugang = Interface-Name, den außerhalb des Modulordners nur Tests nutzen; steht mit Begründung in `scripts/pruefungen/architektur/interfaces/interface-namen-testzugaenge.json`, bei internen Modulen in INTERNE_MODULOPTIONEN.

# Dachmodule und Fachbereiche

## Begriffe

- Dachmodul = Modul, das Submodule enthält
- Submodul = Modul innerhalb eines Dachmoduls; von außerhalb des Dachmoduls nur über das Dachmodul-Interface erreichbar.
- Fachbereich = Ordner ohne eigenes Interface, der fachlich zusammengehörige Module gruppiert.
  - Abgrenzung: Themenbereich = fachliches Thema, dessen Code über mehrere Schichten und unterschiedliche Ordner verteilt ist
  - Unter `<fachbereich>/intern/` liegen Module, die nur Code im Fachbereich verwendet. Ein öffentliches Modul `<fachbereich>/<modul>/` reicht Namen daraus weiter, soweit sie zu seiner Aufgabe gehören.
  - Ein Fachbereich darf reine Typdateien (`*.types.ts`) direkt in seinem Ordner und direkt unter `intern/` führen. Eine öffentliche Typdatei kann Typen definieren oder ausgewählte Typen aus `intern/` weiterreichen.

## Dachmodul oder Fachbereich?

- Dachmodul, wenn Aufrufer Abläufe nutzen, die mehrere Submodule verbinden (z. B. Import: Quelle wählen → konvertieren → abschließen); die Teile bleiben dahinter verborgen.
- Fachbereich, wenn jede Aufrufergruppe im Wesentlichen eine Fähigkeit nutzt und die Fähigkeiten auf einem gemeinsamen internen Kern aufsetzen.
- Ein Modul, dessen Namen teils außerhalb, teils nur im umgebenden Dachmodul oder Fachbereich gebraucht werden, vereint oft zwei Verantwortungen.
- Ein öffentliches Modul eines Fachbereichs, dessen Namen überwiegend nur im Fachbereich gebraucht werden, gehört nach `intern/`.
- Ein Submodul mit eigenen Aufrufergruppen, eigenem Zustand oder Lebenszyklus ist Kandidat zum Herauslösen.
