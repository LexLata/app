# Überblick

Diese Datei erklärt die Zuständigkeiten und Aufrufwege der Entwicklungsskripte.

| Bereich       | Zuständigkeit                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| `pruefungen/` | Regulärer Kurz- und Vollprüfungsablauf sowie Pre-Commit einschließlich Ablaufhilfen und Vertragstests.  |
| `audit/`      | Zentraler Auditablauf (`npm run audit`) und dessen eigene Hilfen.                                       |
| `werkzeuge/`  | Eigenständige Aufrufe, etwa Ressourcenbearbeitung, Messungen, Architekturdiagnostik und Mutationstests. |
| `gemeinsam/`  | Neutrale Implementierung, die tatsächlich von mehreren Skriptbereichen benötigt wird.                   |

Maßgeblich sind die Aufrufwege in [package.json](../package.json), [Pre-Commit](../.husky/pre-commit) und [audit.sh](audit/audit.sh). Eine reguläre Prüfung bleibt auch dann eine Prüfung, wenn Audit oder Werkzeuge sie wiederverwenden. Nicht jede Analyse gehört zum Audit; die Zuordnung ändert keine Ausführungsfrequenz.

## Orientierung

- `pruefungen/ablauf`: Prüfplanung, Ausführung und Pre-Commit-Hilfen.
- `pruefungen/architektur`: Modulschutz, Schnittstellen und Strukturregeln.
- `pruefungen/codequalitaet`: Code-, Dokumentations- und Dateistrukturprüfungen.
- `pruefungen/fachlogik`: fachliche Verträge, Textanzeige und XML-Schema.
- `pruefungen/plattform`: Rust-, Tauri-, Menü- und Tastaturverträge.
- `pruefungen/veroeffentlichung`: Versions-, Lizenz- und Release-Verträge.
- `werkzeuge`: fachliche Gruppen für Architektur, Messungen, Mutation, Ressourcen und Veröffentlichung; eigenständige Einzelwerkzeuge dürfen direkt dort liegen.

## Abhängigkeiten

| Von / nach | Prüfungen | Audit | Werkzeuge | Gemeinsam |
| ---------- | --------- | ----- | --------- | --------- |
| Prüfungen  | ja        | nein  | nein      | ja        |
| Audit      | ja        | ja    | nein      | ja        |
| Werkzeuge  | ja        | nein  | ja        | ja        |
| Gemeinsam  | nein      | nein  | nein      | ja        |

`npm run pruefen:skriptstruktur` ([Skript](pruefungen/architektur/skriptstruktur-pruefen.mjs)) prüft eindeutig erkennbare Einstiege aus diesen Aufrufquellen sowie direkte lokale Imports und Aufrufe gegen diese Zuordnung; unterstützte Aufrufformen und Grenzen stehen im Skriptkopf. Nicht eindeutig auflösbare Aufrufe und Dateien ohne erkannten Einstieg sind kein Fehler.

Neue Skripte nach ihrem Aufrufzusammenhang einordnen, danach fachlich gruppieren. Tests und Konfigurationen beim jeweiligen Gegenstand belassen; die Testzuordnung wird nicht automatisch erzwungen. Mehr als 20 unmittelbare Quell-, Skript-, Test- und zugehörige Konfigurationsdateien ergeben einen Hinweis, keinen Fehler. Keine künstliche Aufteilung zur Einhaltung des Richtwerts; Umstrukturierungen vorher abstimmen. Der bestehende Modulschutz gilt unabhängig von der Skriptgliederung weiter.
