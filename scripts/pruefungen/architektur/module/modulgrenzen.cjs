/**
 * Schema für "nur die Indexdatei eines Moduls darf von außen importiert
 * werden" – automatisch generiert statt pro Modul von Hand geschrieben.
 *
 * Ein Modul ist ein Ordner mit namenskonformem Interface
 * <ordnername>.index.ts. Für jedes Modul des Modulbestands wird eine
 * dependency-cruiser-Regel erzeugt, die erzwingt: Code außerhalb von
 * <pfad>/** darf ausschließlich aus <ordnername>.index.ts importieren, nie
 * direkt aus den Unterordnern/-dateien.
 *
 * Modulbestand (ermittleModulbestand): Jeder unmittelbare Unterordner von
 * <fachbereich>/intern/ ist automatisch ein internes Modul und braucht keinen
 * Eintrag. Alle übrigen Module stehen in EXTERNE_MODULE; ein namenskonformes
 * Interface ohne Eintrag ist ein Strukturfehler. Besondere Optionen interner
 * Module stehen getrennt in INTERNE_MODULOPTIONEN.
 *
 * Bewusst nötige Direktimporte stehen separat in DIREKTIMPORTE. Für jede
 * einzelne Kante wird eine zusätzliche Regel erzeugt. So öffnet eine Ausnahme
 * weder die gesamte Quelle noch das gesamte Zielmodul.
 *
 * Die Gegenrichtung ist ebenfalls geschützt: Implementierungsdateien dürfen
 * ihr eigenes Interface nicht importieren. Testdateien dürfen das Interface
 * prüfen. Optionale relative Pfade in `zusammensetzung` benennen Dateien, von
 * denen Unterbereiche nicht abhängen dürfen (z. B. die vollständige Ansicht).
 * Optionales `attrappeVonAussen` (Grund) erlaubt allein für Attrappen in Tests
 * (scripts/pruefungen/architektur/module/modulgrenzen-attrappen.mjs), das Interface dieses
 * Submoduls auch von außerhalb des umgebenden Moduls zu ersetzen. Das ist eine
 * Ausnahme von der Modulgrenze: Vermerk nur nach vorheriger Abstimmung mit dem
 * Nutzer; nie eigenmächtig setzen, um einen Fund zu beheben.
 *
 * Die Meldungen (comment) nennen bei jedem Fund zulässige Lösungswege und den
 * Abstimmungsvorbehalt; npm run pruefen:modulgrenzen gibt sie mit dem
 * Ausgabetyp err-long aus. */
/* Module außerhalb von <fachbereich>/intern/, mit ihren besonderen Optionen. */
const EXTERNE_MODULE = [
  { pfad: 'src/hooks/app-start' },
  { pfad: 'src/hooks/oeffnungssteuerung' },
  { pfad: 'src/hooks/oeffnen-treffer' },
  { pfad: 'src/hooks/volltextsuch-steuerung' },
  { pfad: 'src/hooks/suchsteuerung' },
  { pfad: 'src/hooks/aktualisierung' },
  { pfad: 'src/hooks/verlauf' },
  { pfad: 'src/hooks/markierungen/aktionskern' },
  { pfad: 'src/desktop/components/hauptfenster/normmodus' },
  { pfad: 'src/desktop/components/hauptfenster/volltextsuche' },
  { pfad: 'src/components/volltextsuch-bausteine' },
  { pfad: 'src/components/dateiaustausch-bedienung' },
  { pfad: 'src/components/banner-bausteine' },
  { pfad: 'src/desktop/components/hauptfenster/meldungsanzeige' },
  { pfad: 'src/components/oeffnen-bausteine' },
  { pfad: 'src/components/gesetzesuebersicht-bausteine' },
  { pfad: 'src/components/suchansicht' },
  { pfad: 'src/lib/domain/aktives-element' },
  { pfad: 'src/lib/gesetz-laden' },
  { pfad: 'src/lib/darstellung' },
  { pfad: 'src/lib/einstellungen' },
  { pfad: 'src/lib/banner' },
  { pfad: 'src/lib/domain/app/oeffnen' },
  { pfad: 'src/desktop/lib/domain/app/tab-bereithaltung' },
  { pfad: 'src/desktop/components/ziehvorschau' },
  { pfad: 'src/lib/plattform/tauri-befehle' },
  { pfad: 'src/lib/plattform/gesetz-vorgangssperre' },
  { pfad: 'src/lib/plattform/tastenkuerzel' },
  { pfad: 'src/components/textanzeige' },
  { pfad: 'src/lib/plattform/fensterkommunikation' },
  { pfad: 'src/desktop/components/hilfsfenster' },
  { pfad: 'src/components/markierungskonfliktansicht' },
  { pfad: 'src/components/markierungsformulare' },
  { pfad: 'src/desktop/components/hilfsfenster/einstellungsfenster' },
  {
    pfad: 'src/desktop/lib/plattform/menu',
  },
  {
    pfad: 'src/lib/import-export',
  },
  {
    pfad: 'src/lib/import-export/datei-import',
  },
  {
    pfad: 'src/lib/persistenz/kern',
  },
  {
    pfad: 'src/lib/persistenz/kern/dateizugriff',
    attrappeVonAussen:
      'Die Persistenz gilt als Hülle des Dateisystems; Tests außerhalb des Kerns ersetzen den Dateizugriff über dieses Interface. Gilt nur für Attrappen, nicht für Importe.',
  },
  {
    pfad: 'src/lib/persistenz/gesetz',
    zusammensetzung: ['gesetzSchreibablauf.ts'],
  },
  { pfad: 'src/lib/persistenz/gesetz/gesetzspeicher' },
  { pfad: 'src/lib/persistenz/gesetz/nichtamtliche-titel' },
  { pfad: 'src/lib/persistenz/gesetz/suchverzeichnis' },
  {
    pfad: 'src/desktop/lib/persistenz/fenster',
  },
  {
    pfad: 'src/lib/import/gesetzesimport',
  },
  { pfad: 'src/lib/import/gesetzesimport/importvorgang' },
  { pfad: 'src/lib/import/entwicklerlauf' },
  { pfad: 'src/lib/import/cloud' },
  { pfad: 'src/lib/import/cloud/bund-quelle' },
  {
    pfad: 'src/lib/import/importindex',
  },
  { pfad: 'src/lib/zitatformatierung' },
  { pfad: 'src/hooks/markierungen/schliessschutz/schliessentscheidung' },
  { pfad: 'src/hooks/markierungen/bearbeitungsanfrage' },
  { pfad: 'src/lib/markierungen/dateiaustausch' },
  {
    pfad: 'src/lib/markierungen/markierungskonflikte',
  },
  {
    pfad: 'src/lib/markierungen/eintrag',
  },
  {
    pfad: 'src/lib/markierungen/hilfsfenster-aktionen',
  },
  { pfad: 'src/lib/domain/einfuehrung' },
  { pfad: 'src/lib/domain/verweiserkennung' },
  {
    pfad: 'src/lib/domain/norm',
  },
  {
    pfad: 'src/lib/domain/textpfad',
  },
  {
    pfad: 'src/components/gesetzestextansicht/auswahl',
  },
  {
    pfad: 'src/desktop/components/seitenleisten',
  },
  {
    pfad: 'src/components/gesetzestextansicht/ansichtssteuerung',
  },
  {
    pfad: 'src/components/gesetzestextansicht/ansichtssteuerung/struktur',
  },
  {
    pfad: 'src/components/gesetzestextansicht/ansichtssteuerung/scrollen',
  },
  {
    pfad: 'src/components/gesetzestextansicht/markierung',
  },
  {
    pfad: 'src/components/gesetzestextansicht/text-darstellung',
  },
  {
    pfad: 'src/components/gesetzestextansicht/baum',
  },
  {
    pfad: 'src/components/overlay-rahmen',
  },
  {
    pfad: 'src/components/bedienbausteine/checkbox',
  },
  {
    pfad: 'src/components/bedienbausteine/scrollbereich',
  },
  { pfad: 'src/components/bedienbausteine/bedienknopf' },
  { pfad: 'src/components/bedienbausteine/einstellungsbausteine' },
  { pfad: 'src/components/bedienbausteine/listenzeile' },
  { pfad: 'src/components/bedienbausteine/suchfeld' },
  { pfad: 'src/components/einstellungsinhalte' },
  { pfad: 'src/desktop/components/hauptfenster/gesetze/gesetzesuebersicht' },
  { pfad: 'src/components/gesetze/gesetzesinformation' },
  { pfad: 'src/components/gesetze/aktualisieren' },
  { pfad: 'src/desktop/components/hauptfenster/importindex-overlay' },
  { pfad: 'src/desktop/components/hauptfenster/verlauf-overlay' },
  { pfad: 'src/desktop/components/hauptfenster/fensterstart' },
  { pfad: 'src/desktop/components/seitenleisten/favoriten' },
  { pfad: 'src/components/hilfe' },
  {
    pfad: 'src/components/gesetzestextansicht',
    zusammensetzung: ['Gesetzestextansicht.tsx'],
  },
];

/* Besondere Optionen interner Module (`zusammensetzung`, `attrappeVonAussen`);
 * nur Einträge mit mindestens einer Option. Interne Module selbst werden
 * automatisch erkannt. */
const INTERNE_MODULOPTIONEN = [];

/* Ausnahmen von der Modulgrenze als einzelne Kanten von → nach. Jeder Eintrag
 * nur nach vorheriger Abstimmung mit dem Nutzer, nie eigenmächtig, um einen
 * Fund zu beheben. `grund` nennt den technischen Anlass der Kante. */
const DIREKTIMPORTE = [
  {
    von: 'src/test/import/dateiImportTesthilfe.ts',
    nach: 'src/lib/import-export/datei-import/gesetzDateiImport.ts',
    grund:
      'Vom Nutzer genehmigt: Einzige Testhilfe für das Einlesen des Datei-Imports (importierePfade) ohne den Overlay-Zustand des Datei-Import-Vorgangs; die App nutzt es nur über starteDateiImport. Tests außerhalb des Moduls importieren von dort.',
  },
  {
    von: 'src/components/gesetzestextansicht/baum/ueberschriftText.integration.test.tsx',
    nach: 'src/lib/import/intern/gesetzesxml-erzeugung/gesetzesxml-erzeugung.index.ts',
    grund:
      'Vom Nutzer genehmigter Integrationstest: Überschrifttext durch XML-Bauer, Parser und bedienbare Anzeige prüfen, ohne die öffentliche Importfassade für Tests zu erweitern.',
  },
  {
    von: 'scripts/pruefungen/fachlogik/absatz-wiederholung.integration.test.ts',
    nach: 'src/components/gesetzestextansicht/text-darstellung/text-darstellung.index.ts',
    grund:
      'Der modulübergreifende Ablauftest prüft Absatzwiederholungen durch Darstellung, Markierungen und Importabschluss.',
  },
  {
    von: 'scripts/pruefungen/fachlogik/absatz-wiederholung.integration.test.ts',
    nach: 'src/lib/markierungen/intern/markierungs-xml/markierungs-xml.index.ts',
    grund:
      'Der modulübergreifende Ablauftest prüft Absatzwiederholungen durch Darstellung, Markierungen und Importabschluss.',
  },
  {
    von: 'scripts/pruefungen/fachlogik/absatz-wiederholung.integration.test.ts',
    nach: 'src/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index.ts',
    grund:
      'Der modulübergreifende Ablauftest prüft Absatzwiederholungen durch Darstellung, Markierungen und Importabschluss.',
  },
  {
    von: 'scripts/pruefungen/fachlogik/absatz-wiederholung.integration.test.ts',
    nach: 'src/lib/import/intern/importabschluss/importabschluss.index.ts',
    grund:
      'Der modulübergreifende Ablauftest prüft Absatzwiederholungen durch Darstellung, Markierungen und Importabschluss.',
  },
  {
    von: 'scripts/pruefungen/fachlogik/markierungskonflikte-beispiele.test.ts',
    nach: 'src/lib/markierungen/markierungskonflikte/markierungskonflikteAufbereitung.ts',
    grund:
      'Die Gesamtabnahme prüft die Doku-Testdaten zu Markierungskonflikten durch Import, Prüfung und sichtbare Zeilentexte.',
  },
  {
    von: 'scripts/pruefungen/fachlogik/markierungskonflikte-beispiele.test.ts',
    nach: 'src/lib/markierungen/intern/markierungs-xml/markierungs-xml.index.ts',
    grund:
      'Die Gesamtabnahme prüft die Doku-Testdaten zu Markierungskonflikten durch Import, Prüfung und sichtbare Zeilentexte.',
  },
  {
    von: 'scripts/pruefungen/fachlogik/markierungskonflikte-beispiele.test.ts',
    nach: 'src/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktPruefung.ts',
    grund:
      'Die Gesamtabnahme prüft die Doku-Testdaten zu Markierungskonflikten durch Import, Prüfung und sichtbare Zeilentexte.',
  },
  {
    von: 'scripts/pruefungen/fachlogik/markierungskonflikte-beispiele.test.ts',
    nach: 'src/lib/import/gesetzesimport/dateiimport/gesetzDateiVerarbeitung.ts',
    grund:
      'Die Gesamtabnahme prüft die Doku-Testdaten zu Markierungskonflikten durch Import, Prüfung und sichtbare Zeilentexte.',
  },
  {
    von: 'scripts/pruefungen/fachlogik/markierungskonflikte-beispiele.test.ts',
    nach: 'src/lib/import-export/datei-import/formatErkennung.ts',
    grund:
      'Die Gesamtabnahme prüft die Doku-Testdaten zu Markierungskonflikten durch Import, Prüfung und sichtbare Zeilentexte.',
  },
  {
    von: 'scripts/werkzeuge/entwicklerlauf/praefixdiagnoseAuswertung.ts',
    nach: 'src/lib/import/intern/praefixstruktur/praefixstrukturXml.ts',
    grund: 'Das Diagnosewerkzeug liest PräfixstrukturXML; ein eigenes Modul dafür ist Nicht-Ziel.',
  },
  {
    von: 'scripts/werkzeuge/entwicklerlauf/praefixdiagnoseAuswertung.test.ts',
    nach: 'src/lib/import/intern/praefixstruktur/praefixstrukturXml.ts',
    grund: 'Das Diagnosewerkzeug liest PräfixstrukturXML; ein eigenes Modul dafür ist Nicht-Ziel.',
  },
  {
    von: 'scripts/werkzeuge/messungen/adressierbarkeit.ts',
    nach: 'src/lib/domain/norm/normAufloesung.ts',
    grund: 'Das Diagnosewerkzeug ermittelt Präfixe einer Norm und löst Ausgangsstellen auf.',
  },
  {
    von: 'scripts/werkzeuge/messungen/adressierbarkeit.ts',
    nach: 'src/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktPruefung.ts',
    grund: 'Das Diagnosewerkzeug ermittelt Präfixe einer Norm und löst Ausgangsstellen auf.',
  },
  {
    von: 'scripts/werkzeuge/ressourcen/pruefeEuropaKuratiertAuswertung.ts',
    nach: 'src/lib/import/intern/importindexbestand/importindexVertrag.types.ts',
    grund: 'Das Prüfwerkzeug prüft die kuratierte EU-Liste und den Importindex.',
  },
  {
    von: 'scripts/werkzeuge/ressourcen/pruefeEuropaKuratiertAuswertung.ts',
    nach: 'src/lib/import/intern/importindexbestand/importindexValidierung.ts',
    grund: 'Das Prüfwerkzeug prüft die kuratierte EU-Liste und den Importindex.',
  },
  {
    von: 'scripts/werkzeuge/ressourcen/pruefeEuropaKuratiertAuswertung.ts',
    nach: 'src/lib/import/intern/importindexbestand/europaKuratiert.ts',
    grund: 'Das Prüfwerkzeug prüft die kuratierte EU-Liste und den Importindex.',
  },
  {
    von: 'scripts/werkzeuge/entwicklerlauf/grundbestand.ts',
    nach: 'src/lib/import/intern/importindexbestand/importindexValidierung.ts',
    grund:
      'Der Grundbestand wird vor dem Entwicklerlauf mit dem Leser der App gegen den Importindex geprüft.',
  },
  {
    von: 'scripts/werkzeuge/entwicklerlauf/grundbestand.ts',
    nach: 'src/lib/import/intern/importindexbestand/europaKuratiert.ts',
    grund:
      'Der Grundbestand wird vor dem Entwicklerlauf mit dem Leser der App gegen die kuratierte EU-Liste geprüft.',
  },
  {
    von: 'scripts/werkzeuge/entwicklerlauf/verweisdiagnose/verweisdiagnoseAblauf.ts',
    nach: 'src/lib/import/entwicklerlauf/entwicklerlaufReferenzen.ts',
    grund:
      'Vom Nutzer genehmigt: Die Offline-Diagnose prüft mit derselben Referenzlogik wie der Entwicklerlauf; ein öffentlicher Zugang nur für das Werkzeug ist Nicht-Ziel.',
  },
  {
    von: 'scripts/werkzeuge/entwicklerlauf/gesetzePlanung.ts',
    nach: 'src/lib/import/entwicklerlauf/euHerkunft.ts',
    grund:
      'Vom Nutzer genehmigt: Planung braucht dieselbe fachliche EU-Herkunftsprüfung wie die App (Plan Entwicklerlauf vereinheitlichen, Phase 4).',
  },
  {
    von: 'scripts/werkzeuge/entwicklerlauf/praefixstrukturenPlanung.ts',
    nach: 'src/lib/import/intern/praefixstruktur/praefixstrukturXml.ts',
    grund:
      'Vom Nutzer genehmigt: Planung und Listenarchivierung lesen bzw. bereinigen PräfixstrukturXML direkt mit dem Formatbesitzer der App (Plan Entwicklerlauf vereinheitlichen, Phase 5/7).',
  },
];

/* Modulbestand und Fachbereiche (G3 b im Fahrplan Modulzuschnitt): Jeder
 * reale Ordner `intern/` unter src/ macht seinen Elternordner zum Fachbereich.
 * Die Module darin erreicht nur Code innerhalb des Fachbereichs; die Sperre
 * hängt am Pfad und greift ohne Eintrag (fail closed). Ein öffentliches Modul
 * des Fachbereichs reicht einzelne Namen daraus weiter
 * (eslint-rules/interface-weiterreichen.cjs, Eindeutigkeit:
 * scripts/pruefungen/architektur/interfaces/weiterreichen-eindeutig.mjs).
 * Struktur: Der Fachbereich hat kein eigenes Interface (sonst Dachmodul),
 * `intern/` enthält unmittelbar nur reine Typdateien und Modulordner; jeder
 * Modulordner braucht sein Interface. Unterordner eines internen Moduls sind
 * nur mit eigenem Interface Module und brauchen dann einen Eintrag in
 * EXTERNE_MODULE. Symbolische Verweise werden nicht verfolgt; als Modulordner,
 * Interface oder Typdatei sind sie unzulässig. Alle Prüfungen beziehen ihren
 * Bestand aus ermittleModulbestand für die jeweils geprüfte Wurzel. */
const fs = require('node:fs');
const path = require('node:path');

const INTERN = 'intern';
const MODULGRENZEN_DATEI = 'scripts/pruefungen/architektur/module/modulgrenzen.cjs';

const vergleiche = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const interfaceName = (pfad) => `${path.posix.basename(pfad)}.index.ts`;

function eintraege(wurzel, ordner) {
  return fs
    .readdirSync(path.join(wurzel, ordner), { withFileTypes: true })
    .sort((a, b) => vergleiche(a.name, b.name));
}

/**
 * Art des Pfads unterhalb der Wurzel, ohne symbolische Verweise zu verfolgen.
 * Jeder Teil muss exakt so geschrieben im Elternordner stehen, damit
 * Dateisysteme ohne Unterscheidung der Groß-/Kleinschreibung nichts verdecken.
 */
function artVon(wurzel, pfad) {
  let aktuell = wurzel;
  let status;
  for (const teil of pfad.split('/')) {
    if (status && !status.isDirectory()) return 'fehlt';
    if (!fs.readdirSync(aktuell).includes(teil)) return 'fehlt';
    aktuell = path.join(aktuell, teil);
    status = fs.lstatSync(aktuell);
    if (status.isSymbolicLink()) return 'verweis';
  }
  return status.isDirectory() ? 'ordner' : status.isFile() ? 'datei' : 'sonstiges';
}

function interfaceFehler(wurzel, pfad, art) {
  const name = interfaceName(pfad);
  const vorhanden = artVon(wurzel, `${pfad}/${name}`);
  if (vorhanden === 'datei') return [];
  const grund = vorhanden === 'fehlt' ? 'fehlt' : 'ist keine reguläre Datei';
  return [`${pfad}: ${art} ohne Interface ${name} (${grund}).`];
}

/** Reale Ordner unter src/ mit Fachbereichen und Ordnern, die ein namenskonformes Interface tragen. */
function durchsuche(wurzel) {
  const fachbereiche = [];
  const interfaceordner = [];
  const besuche = (ordner) => {
    for (const eintrag of eintraege(wurzel, ordner)) {
      if (eintrag.name === interfaceName(ordner)) interfaceordner.push(ordner);
      if (!eintrag.isDirectory() || eintrag.name === 'node_modules') continue;
      if (eintrag.name === INTERN) fachbereiche.push(ordner);
      besuche(`${ordner}/${eintrag.name}`);
    }
  };
  if (artVon(wurzel, 'src') === 'ordner') besuche('src');
  return { fachbereiche: fachbereiche.sort(vergleiche), interfaceordner };
}

function fachbereichsstruktur(wurzel, fachbereich, interfaceordner) {
  const fehler = [];
  const interneModule = [];
  if (interfaceordner.includes(fachbereich))
    fehler.push(
      `${fachbereich} hat ein eigenes Interface (${interfaceName(fachbereich)}); ${INTERN}/ ist nur in einem Fachbereich ohne Interface zulässig.`,
    );
  const intern = `${fachbereich}/${INTERN}`;
  for (const eintrag of eintraege(wurzel, intern)) {
    const pfad = `${intern}/${eintrag.name}`;
    if (eintrag.isFile() && eintrag.name.endsWith('.types.ts')) continue;
    if (eintrag.isDirectory()) interneModule.push(pfad);
    else if (eintrag.isSymbolicLink())
      fehler.push(
        `${pfad}: symbolischer Verweis in ${INTERN}/; zulässig sind nur reale Modulordner und reine Typdateien (*.types.ts).`,
      );
    else
      fehler.push(`${pfad}: ${INTERN}/ enthält nur Modulordner und reine Typdateien (*.types.ts).`);
  }
  for (const pfad of interneModule) fehler.push(...interfaceFehler(wurzel, pfad, 'internes Modul'));
  return { fehler, interneModule };
}

function doppelte(eintraege, liste) {
  const gesehen = new Set();
  const fehler = [];
  for (const { pfad } of eintraege) {
    if (gesehen.has(pfad)) fehler.push(`${pfad}: mehrfach in ${liste} (${MODULGRENZEN_DATEI}).`);
    gesehen.add(pfad);
  }
  return fehler;
}

/**
 * Fachbereiche und effektive Module der Wurzel mit
 * allen Strukturfehlern; Pfade projektrelativ mit '/', sortiert.
 * @param {string} wurzel
 * @param {{ externeModule?: {pfad: string}[], interneModuloptionen?: {pfad: string}[] }} konfiguration
 */
function erfasseModulbestand(wurzel, { externeModule = [], interneModuloptionen = [] } = {}) {
  const { fachbereiche, interfaceordner } = durchsuche(wurzel);
  const fehler = [];
  const interneModule = [];
  for (const fachbereich of fachbereiche) {
    const struktur = fachbereichsstruktur(wurzel, fachbereich, interfaceordner);
    fehler.push(...struktur.fehler);
    interneModule.push(...struktur.interneModule);
  }

  fehler.push(...doppelte(externeModule, 'EXTERNE_MODULE'));
  for (const { pfad } of new Map(externeModule.map((m) => [m.pfad, m])).values()) {
    const art = artVon(wurzel, pfad);
    if (path.posix.basename(path.posix.dirname(pfad)) === INTERN)
      fehler.push(
        `${pfad}: interne Module werden automatisch erkannt; Eintrag aus EXTERNE_MODULE entfernen (besondere Optionen in INTERNE_MODULOPTIONEN).`,
      );
    else if (art !== 'ordner')
      fehler.push(
        `${pfad}: in EXTERNE_MODULE eingetragen, aber ${art === 'fehlt' ? 'kein Ordner vorhanden' : 'kein realer Ordner'}.`,
      );
    else fehler.push(...interfaceFehler(wurzel, pfad, 'Modul'));
  }

  fehler.push(...doppelte(interneModuloptionen, 'INTERNE_MODULOPTIONEN'));
  const optionen = new Map();
  for (const eintrag of interneModuloptionen) {
    if (!interneModule.includes(eintrag.pfad))
      fehler.push(
        `${eintrag.pfad}: in INTERNE_MODULOPTIONEN eingetragen, aber kein internes Modul.`,
      );
    else if (Object.keys(eintrag).length < 2)
      fehler.push(`${eintrag.pfad}: Eintrag in INTERNE_MODULOPTIONEN ohne Option; entfernen.`);
    optionen.set(eintrag.pfad, eintrag);
  }

  const module = new Map();
  for (const modul of externeModule)
    if (path.posix.basename(path.posix.dirname(modul.pfad)) !== INTERN)
      module.set(modul.pfad, modul);
  for (const pfad of interneModule) module.set(pfad, optionen.get(pfad) ?? { pfad });
  for (const ordner of interfaceordner)
    if (!module.has(ordner) && !fachbereiche.includes(ordner))
      fehler.push(
        `${ordner}/${interfaceName(ordner)}: namenskonformes Interface ohne Eintrag in EXTERNE_MODULE (${MODULGRENZEN_DATEI}).`,
      );

  return {
    module: [...module.values()].sort((a, b) => vergleiche(a.pfad, b.pfad)),
    fachbereiche,
    fehler,
  };
}

/** Wie erfasseModulbestand; wirft bei Strukturfehlern. */
function ermittleModulbestand(wurzel, konfiguration) {
  const { fehler, ...bestand } = erfasseModulbestand(wurzel, konfiguration);
  if (fehler.length) throw new Error(`Modulbestand fehlerhaft:\n${fehler.join('\n')}`);
  return bestand;
}

/**
 * Konfiguration (MODULGRENZEN_DATEI) und Modulbestand der Wurzel samt
 * Direktimporten; wirft bei Strukturfehlern, ohne `streng` stehen sie in `fehler`.
 */
function ladeModulbestand(wurzel, { streng = true } = {}) {
  const datei = path.join(wurzel, MODULGRENZEN_DATEI);
  const konfiguration = fs.existsSync(datei) ? require(datei) : {};
  const eingabe = {
    externeModule: konfiguration.EXTERNE_MODULE ?? [],
    interneModuloptionen: konfiguration.INTERNE_MODULOPTIONEN ?? [],
  };
  const bestand = streng
    ? ermittleModulbestand(wurzel, eingabe)
    : erfasseModulbestand(wurzel, eingabe);
  return { ...bestand, direktimporte: konfiguration.DIREKTIMPORTE ?? [] };
}

/**
 * Fachbereich der Typdatei (projektrelativer Pfad), wenn sie unmittelbar in
 * einem Fachbereich des Bestands oder in seinem intern/ liegt. Rein pfadbezogen,
 * damit auch noch nicht gespeicherte Dateien eingeordnet werden.
 */
function fachbereichsTypdatei({ fachbereiche }, pfad) {
  if (!pfad.endsWith('.types.ts')) return undefined;
  const ordner = path.posix.dirname(pfad);
  if (fachbereiche.includes(ordner)) return { fachbereich: ordner, intern: false };
  if (path.posix.basename(ordner) === INTERN && fachbereiche.includes(path.posix.dirname(ordner)))
    return { fachbereich: path.posix.dirname(ordner), intern: true };
  return undefined;
}

const ABSTIMMUNGSVORBEHALT =
  'Nicht umgehen: Keine Ausnahme in DIREKTIMPORTE ohne vorherige Abstimmung mit dem Nutzer (scripts/pruefungen/architektur/module/modulgrenzen.cjs).';

/** Lösungswege und Abstimmungsvorbehalt für die Meldung eines Grenzfunds. */
function loesung(zugang) {
  return `Lösung: ${zugang} oder den Code ins zuständige Modul verschieben; sonst den Nutzer fragen. ${ABSTIMMUNGSVORBEHALT}`;
}
const LOESUNG_MODUL = loesung('über das Interface des Moduls importieren');
const LOESUNG_FACHBEREICH = loesung(
  'ein öffentliches Modul des Fachbereichs oder seinen öffentlichen Typzugang nutzen',
);

function regexLiteral(pfad) {
  return `^${pfad.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
}

function regelName(pfad) {
  return pfad
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

function modulRegeln(module, direktimporte = DIREKTIMPORTE) {
  return module.flatMap(({ pfad, zusammensetzung = [] }) => {
    const modul = pfad.split('/').pop();
    const passendeDirektimporte = direktimporte.filter(({ nach }) => nach.startsWith(`${pfad}/`));
    const quellen = [...new Set(passendeDirektimporte.map(({ von }) => von))];
    const basisRegel = {
      name: `nur-${modul}-index-darf-von-aussen-genutzt-werden`,
      severity: 'error',
      comment:
        `Code außerhalb von ${pfad}/** darf ausschließlich aus ${modul}.index.ts importieren, ` +
        `nie direkt aus den Unterordnern/-dateien. ${LOESUNG_MODUL}`,
      from: { pathNot: [`^${pfad}/`, ...quellen.map(regexLiteral)] },
      to: {
        path: [`^${pfad}/`],
        pathNot: [`^${pfad}/${modul}\\.index\\.ts$`],
      },
    };

    const direktimportRegeln = quellen.map((von) => {
      const erlaubteImporte = passendeDirektimporte.filter((eintrag) => eintrag.von === von);
      return {
        name: `nur-definierte-direktimporte-${regelName(von)}-nach-${modul}`,
        severity: 'error',
        comment:
          `Für ${von} sind innerhalb von ${pfad} nur die Modulfassade und die ausdrücklich definierten Direktimporte erlaubt. ` +
          `${erlaubteImporte.map(({ grund }) => grund).join(' ')} ${LOESUNG_MODUL}`,
        from: { path: [regexLiteral(von)] },
        to: {
          path: [`^${pfad}/`],
          pathNot: [
            `^${pfad}/${modul}\\.index\\.ts$`,
            ...erlaubteImporte.map(({ nach }) => regexLiteral(nach)),
          ],
        },
      };
    });

    const rueckimportRegeln = [
      {
        name: `kein-interner-fassadenimport-${regelName(pfad)}`,
        severity: 'error',
        comment:
          'Interne Implementierung verwendet gemeinsame Definitionen oder Submodule statt des eigenen äußeren Interfaces; Interface-Tests dürfen das Interface prüfen.',
        from: { path: [`^${pfad}/`], pathNot: ['\\.test\\.tsx?$'] },
        to: { path: [regexLiteral(`${pfad}/${modul}.index.ts`)] },
      },
    ];
    if (zusammensetzung.length)
      rueckimportRegeln.push({
        name: `keine-rueckimporte-in-zusammensetzung-${regelName(pfad)}`,
        severity: 'error',
        comment:
          'Unterbereiche dürfen nicht von der übergeordneten Zusammensetzung abhängen; Tests der vollständigen Ansicht bleiben erlaubt.',
        from: { path: [`^${pfad}/[^/]+/`], pathNot: ['\\.test\\.tsx?$'] },
        to: { path: zusammensetzung.map((datei) => regexLiteral(`${pfad}/${datei}`)) },
      });
    return [basisRegel, ...direktimportRegeln, ...rueckimportRegeln];
  });
}

/** Sperre je Fachbereich: `<fachbereich>/intern/**` nur von innerhalb des Fachbereichs; Ausnahmen nur als einzelne DIREKTIMPORTE-Kanten. */
function fachbereichRegeln(fachbereiche, direktimporte = DIREKTIMPORTE) {
  return fachbereiche.flatMap((fachbereich) => {
    const intern = `${fachbereich}/${INTERN}`;
    const passendeDirektimporte = direktimporte.filter(({ nach }) => nach.startsWith(`${intern}/`));
    const quellen = [...new Set(passendeDirektimporte.map(({ von }) => von))];
    const basisRegel = {
      name: `intern-nur-im-fachbereich-${regelName(fachbereich)}`,
      severity: 'error',
      comment: `Die Module und Typdateien in ${intern}/ sind intern: Nur Code innerhalb von ${fachbereich}/ verwendet sie; außen gilt ein öffentlicher Zugang des Fachbereichs, der einzelne Namen weiterreicht. ${LOESUNG_FACHBEREICH}`,
      from: { pathNot: [`^${fachbereich}/`, ...quellen.map(regexLiteral)] },
      to: { path: [`^${intern}/`] },
    };
    const direktimportRegeln = quellen.map((von) => {
      const erlaubteImporte = passendeDirektimporte.filter((eintrag) => eintrag.von === von);
      return {
        name: `nur-definierte-direktimporte-${regelName(von)}-nach-${regelName(intern)}`,
        severity: 'error',
        comment:
          `Für ${von} sind in ${intern} nur die ausdrücklich definierten Direktimporte erlaubt. ` +
          `${erlaubteImporte.map(({ grund }) => grund).join(' ')} ${LOESUNG_FACHBEREICH}`,
        from: { path: [regexLiteral(von)] },
        to: {
          path: [`^${intern}/`],
          pathNot: erlaubteImporte.map(({ nach }) => regexLiteral(nach)),
        },
      };
    });
    return [basisRegel, ...direktimportRegeln];
  });
}

/** Laufzeitimporte auf Fachbereichs-Typdateien sind auch innerhalb des Fachbereichs unzulässig. */
function typzugangRegeln(fachbereiche) {
  return fachbereiche.map((fachbereich) => ({
    name: `nur-typzugriff-${regelName(fachbereich)}`,
    severity: 'error',
    comment: 'Fachbereichs-Typdateien ausschließlich über Typimporte oder Typexporte verwenden.',
    from: {},
    to: {
      path: [`^${fachbereich}/(?:intern/)?[^/]+\\.types\\.ts$`],
      dependencyTypesNot: ['type-only', 'type-import'],
    },
  }));
}

// Tatsächlich reine Bibliotheksbereiche; nur bestehende Typverträge sind offen.
const REINE_BEREICHE = '^src/(desktop/)?lib/(domain|darstellung|utils)/';
const ABLAUFBEREICHE =
  '^src/(desktop/)?lib/(import(?:-export)?|markierungen|banner|einstellungen|plattform|persistenz|gesetz-laden)/';
// Nur direkte Zugriffe verbieten: Quellen- und Abschlussfassaden dürfen ihre
// bestehenden internen App-Speicherabhängigkeiten behalten.
const ENTWICKLERLAUF_REGELN = [
  {
    name: 'app-ohne-entwicklerlaufsteuerung',
    severity: 'error',
    comment: 'Nur der Entwicklungsstart in main.tsx darf den Entwicklerlauf zur Laufzeit laden.',
    from: {
      path: '^src/',
      pathNot: ['^src/lib/import/entwicklerlauf/', '^src/main\\.tsx$', '\\.test\\.tsx?$'],
    },
    to: { path: '^src/lib/import/entwicklerlauf/', dependencyTypesNot: ['type-only'] },
  },
  {
    name: 'entwicklerlauf-einstieg-nur-dynamisch',
    severity: 'error',
    comment: 'main.tsx lädt den Entwicklerlauf dynamisch über sein Interface.',
    from: { path: '^src/main\\.tsx$' },
    to: {
      path: '^src/lib/import/entwicklerlauf/',
      dynamic: false,
      dependencyTypesNot: ['type-only'],
    },
  },
  {
    name: 'entwicklerlauf-ohne-app-speicher',
    severity: 'error',
    comment:
      'Entwicklerlauf und reine Quellenoperationen speichern ausschließlich über die Repository-Commands; bestehender Indexabgleich bleibt hinter seiner Fassade erlaubt.',
    from: {
      path: [
        '^src/lib/import/intern/praefixstruktur/',
        '^src/lib/import/entwicklerlauf/',
        '^src/lib/import/intern/quellenabruf/',
        '^src/lib/import/intern/eu/(euDownload|euKonvertierung|erwaegungsgruendeEU)\\.ts$',
        '^src/lib/import/intern/bw/gesetzKonvertierungBW\\.ts$',
        '^src/lib/import/intern/(bund|bw)/gesetzDownload(Bund|BW)\\.ts$',
      ],
      pathNot: ['\\.test\\.tsx?$'],
    },
    to: {
      path: '^src/lib/(persistenz|markierungen|einstellungen|gesetz-laden|banner)/',
      dependencyTypesNot: ['type-only'],
    },
  },
];
// Benannte Testausnahmen der Importrichtung gemeinsam → App: Quelle (Testdatei im
// gemeinsamen Bereich) und einziges erlaubtes Ziel. Genutzt von dependency-cruiser.cjs
// (gewöhnliche Importe) und modulgrenzen-attrappen.mjs (Attrappenziele, Testhelfer).
const APP_TESTAUSNAHMEN = {
  // Weitergabetest der Gesetzestextansicht mit der mobilen Gesetzesansicht.
  MOBILE_TESTQUELLE:
    '^src/components/gesetzestextansicht/ansichtssteuerung/scrollen/Gesetzestextansicht\\.weitergabe\\.test\\.tsx$',
  MOBILE_TESTZIEL: '^src/mobile/screens/GesetzTextScreen\\.tsx$',
};

module.exports = {
  APP_TESTAUSNAHMEN,
  EXTERNE_MODULE,
  INTERNE_MODULOPTIONEN,
  DIREKTIMPORTE,
  MODULGRENZEN_DATEI,
  modulRegeln,
  ermittleModulbestand,
  erfasseModulbestand,
  ladeModulbestand,
  fachbereichsTypdatei,
  typzugangRegeln,
  fachbereichRegeln,
  REINE_BEREICHE,
  ABLAUFBEREICHE,
  ENTWICKLERLAUF_REGELN,
};
