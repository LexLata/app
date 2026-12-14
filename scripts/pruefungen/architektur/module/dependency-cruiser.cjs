/**
 * dependency-cruiser Konfiguration für LexLata.
 *
 * Prüft nicht nur generische Hygiene (Zyklen, verwaiste Module), sondern
 * setzt vor allem eine konkrete, bereits im Code dokumentierte Regel technisch
 * durch: die AppData-Pfadauflösung darf ausschließlich über den Wrapper
 * appDatenZugriff.ts laufen. Allgemeine Ressourcen-/Exportpfade laufen über
 * die eingeschränkten Helfer in lib/plattform/dateipfade.ts
 * (BaseDirectory würde den Ordner nach dem App-Identifier benennen –
 * siehe Kommentarkopf in appDatenZugriff.ts).
 *
 * Lauf: npm run pruefen:modulgrenzen
 */
const path = require('node:path');
const {
  modulRegeln,
  ladeModulbestand,
  fachbereichRegeln,
  typzugangRegeln,
  REINE_BEREICHE,
  ABLAUFBEREICHE,
  ENTWICKLERLAUF_REGELN,
  APP_TESTAUSNAHMEN,
} = require('./modulgrenzen.cjs');

// Modulbestand der Projektwurzel; Strukturfehler brechen die Prüfung ab.
const {
  module: modulliste,
  fachbereiche,
  direktimporte,
} = ladeModulbestand(path.resolve(__dirname, '../../../..'));

const TESTDATEI = '\\.test\\.tsx?$';
const TESTQUELLEN = [TESTDATEI, '^src/test/'];
const CLOUDQUELLEN = '^src/lib/import/cloud/';
const QUELLEN_OHNE_WEBLAUFZEIT = [...TESTQUELLEN, CLOUDQUELLEN];
const { MOBILE_TESTQUELLE, MOBILE_TESTZIEL } = APP_TESTAUSNAHMEN;
// Gemeinsamer Bereich beider Apps; er importiert nie aus desktop/ oder mobile/.
const GEMEINSAM = '^src/(components|hooks|lib)/';
const LIB = '^src/(desktop/)?lib/';
module.exports = {
  forbidden: [
    {
      name: 'ziehvorschauseite-bleibt-eigenstaendig',
      severity: 'error',
      from: {
        path: '^src/desktop/components/ziehvorschau/ziehvorschau\\.(start|darstellung)\\.ts$',
      },
      to: { pathNot: '^src/desktop/components/ziehvorschau/ziehvorschau\\.darstellung\\.ts$' },
    },
    ...ENTWICKLERLAUF_REGELN,
    {
      name: 'bannerhost-implementierung-nur-ueber-interface',
      severity: 'error',
      from: {
        pathNot:
          '^src/desktop/components/hauptfenster/meldungsanzeige/meldungsanzeige\\.index\\.ts$',
      },
      to: { path: '^src/desktop/components/hauptfenster/meldungsanzeige/BannerHost\\.tsx$' },
    },
    {
      name: 'bannerhost-nur-im-hauptfenstereinstieg',
      severity: 'error',
      comment:
        'BannerHost gehört ausschließlich in den Desktop-Hauptansichtseinstieg App.tsx und die benannten Tests.',
      from: {
        pathNot: [
          '^src/desktop/App\\.tsx$',
          '^src/desktop/components/hauptfenster/meldungsanzeige/BannerHost\\.test\\.tsx$',
          '^src/desktop/components/hauptfenster/meldungsanzeige/BannerHost\\.grenze\\.test\\.tsx$',
          '^src/desktop/components/seitenleisten/favoriten/Favoritenleiste\\.integration\\.test\\.tsx$',
          '^src/test/einfuehrung/EinfuehrungBedienungProbe\\.tsx$',
        ],
      },
      to: {
        path: '^src/desktop/components/hauptfenster/meldungsanzeige/meldungsanzeige\\.index\\.ts$',
      },
    },
    {
      name: 'bannerhost-mobil-nur-in-der-app-huelle',
      severity: 'error',
      from: { pathNot: '^src/mobile/MobileApp\\.tsx$' },
      to: { path: '^src/mobile/banner/MobileBannerHost\\.tsx$' },
    },
    {
      name: 'bannerhost-app-huellen-nur-ueber-einstieg',
      severity: 'error',
      comment:
        'Die App-Hüllen dürfen außerhalb von Tests nur über main.tsx geladen werden. Damit können Fachlogik und gemeinsame Komponenten die Renderer auch indirekt nicht beziehen.',
      from: { pathNot: ['^src/main\\.tsx$', ...TESTQUELLEN] },
      to: { path: ['^src/desktop/App\\.tsx$', '^src/mobile/MobileApp\\.tsx$'] },
    },
    {
      name: 'reine-bereiche-ohne-ablaufkopplung',
      severity: 'error',
      comment:
        'Domain, Darstellung und technische Helfer verwenden Ablaufbereiche ausschließlich als reine Typverträge; Integrationsprüfungen bleiben erlaubt.',
      from: { path: REINE_BEREICHE, pathNot: TESTDATEI },
      to: { path: ABLAUFBEREICHE, dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'lib-importiert-nur-lib',
      severity: 'error',
      comment: 'lib darf keine Hooks oder Bedienoberflächen importieren.',
      from: { path: LIB, pathNot: TESTDATEI },
      to: { path: '^src/', pathNot: LIB },
    },
    {
      name: 'lib-tests-importieren-nur-lib-oder-tests',
      severity: 'error',
      comment:
        'lib-Tests dürfen gemeinsame Testhelfer verwenden, aber keine beliebigen Hooks oder Oberflächen.',
      from: { path: '^src/(desktop/)?lib/.*\\.test\\.tsx?$' },
      to: { path: '^src/', pathNot: [LIB, ...TESTQUELLEN] },
    },
    {
      name: 'lib-ohne-react',
      severity: 'error',
      comment:
        'src/lib und src/desktop/lib bleiben frei von react und react-dom, auch von reinen Typimporten; Tests dürfen React nutzen. Lösung: Hook nach `src/hooks/` verschieben; Zustand und Logik bleiben in `src/lib/`. Reine Typen aus Typpaketen wie `csstype` beziehen.',
      from: { path: LIB, pathNot: TESTDATEI },
      to: { path: '^node_modules/(?:@types/)?react(?:-dom)?(?:/|$)' },
    },
    {
      name: 'hooks-importieren-keine-oberflaeche',
      severity: 'error',
      comment:
        'Die Oberfläche verwendet Hooks; Hooks dürfen nicht von Oberfläche oder App-Einstiegen abhängen.',
      from: { path: '^src/(desktop/)?hooks/' },
      to: {
        path: [
          '^src/components/',
          '^src/desktop/components/',
          '^src/mobile/',
          '^src/[^/]+\\.tsx?$',
          '^src/desktop/App\\.tsx$',
        ],
      },
    },
    {
      name: 'gemeinsam-importiert-keine-app',
      severity: 'error',
      comment:
        'components/, hooks/ und lib/ sind beiden Apps gemeinsam und importieren nie aus desktop/ oder mobile/; zulässig nur die benannte Testausnahme.',
      from: {
        path: GEMEINSAM,
        pathNot: MOBILE_TESTQUELLE,
      },
      to: { path: '^src/(desktop|mobile)/' },
    },
    {
      name: 'desktop-importiert-kein-mobile',
      severity: 'error',
      comment: 'Desktop- und Mobile-App importieren nie voneinander.',
      from: { path: '^src/desktop/' },
      to: { path: '^src/mobile/' },
    },
    {
      name: 'mobile-importiert-kein-desktop',
      severity: 'error',
      comment: 'Desktop- und Mobile-App importieren nie voneinander.',
      from: { path: '^src/mobile/' },
      to: { path: '^src/desktop/' },
    },
    {
      name: 'mobile-weitergabetest-nur-benanntes-ziel',
      severity: 'error',
      comment: 'Die Testausnahme erlaubt ausschließlich die geprüfte mobile Gesetzesansicht.',
      from: { path: MOBILE_TESTQUELLE },
      to: { path: '^src/(mobile|desktop)/', pathNot: MOBILE_TESTZIEL },
    },
    {
      name: 'anwendung-importiert-keine-tests',
      severity: 'error',
      comment: 'Testhelfer und Testdateien gehören nicht in den Anwendungscode.',
      from: { path: '^src/', pathNot: TESTQUELLEN },
      to: { path: TESTQUELLEN },
    },
    {
      name: 'app-ohne-cloudsteuerung',
      severity: 'error',
      comment: 'Die Cloud-Fassade bleibt außerhalb des Frontend-Ladepfades.',
      from: { path: '^src/', pathNot: QUELLEN_OHNE_WEBLAUFZEIT },
      to: { path: CLOUDQUELLEN, dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'cloud-ohne-tauri',
      severity: 'error',
      comment: 'Der Node-Cloud-Lauf verwendet ausschließlich lokale Node-Ein-/Ausgabe.',
      from: { path: CLOUDQUELLEN, pathNot: TESTQUELLEN },
      to: {
        path: '^node_modules/@tauri-apps/|^src/lib/plattform/',
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      name: 'keine-dev-pakete-im-anwendungscode',
      severity: 'error',
      comment: 'Entwicklungswerkzeuge gehören nicht zur Weboberfläche.',
      from: { path: '^src/', pathNot: QUELLEN_OHNE_WEBLAUFZEIT },
      to: { dependencyTypes: ['npm-dev'], dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'keine-node-module-im-anwendungscode',
      severity: 'error',
      comment: 'Die Tauri-Weboberfläche hat keine Node-Laufzeit.',
      from: { path: '^src/', pathNot: QUELLEN_OHNE_WEBLAUFZEIT },
      to: { dependencyTypes: ['core'], dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'fachliche-module-ohne-tauri',
      severity: 'error',
      comment:
        'Domain, Darstellung und technische Helfer bleiben unabhängig von Tauri; DOM-Auswertung bleibt erlaubt. React schließt `lib-ohne-react` für ganz src/lib und src/desktop/lib aus.',
      from: { path: '^src/(desktop/)?lib/(domain|darstellung|utils)/', pathNot: TESTDATEI },
      to: { path: '^node_modules/@tauri-apps/' },
    },
    {
      name: 'utils-importiert-keine-domain',
      severity: 'error',
      comment:
        'Technische Helfer dürfen nicht von Fachwerten oder fachlicher Validierung abhängen.',
      from: { path: '^src/(desktop/)?lib/utils/', pathNot: TESTDATEI },
      to: { path: '^src/(desktop/)?lib/domain/' },
    },
    {
      name: 'domain-importiert-keine-darstellung',
      severity: 'error',
      comment: 'Domain bleibt unabhängig von der Darstellung; Tests dürfen Integrationen prüfen.',
      from: { path: '^src/(desktop/)?lib/domain/', pathNot: TESTDATEI },
      to: { path: '^src/(desktop/)?lib/darstellung/' },
    },
    {
      name: 'domain-importiert-persistenz-nur-als-typen',
      severity: 'error',
      comment:
        'Domain darf den Vertrag gespeicherter Daten als reine Typen verwenden; Speicherzugriffe und andere Laufzeitimporte bleiben bei den Aufrufern. Tests dürfen Integrationen prüfen.',
      from: { path: '^src/(desktop/)?lib/domain/', pathNot: TESTDATEI },
      to: { path: '^src/(desktop/)?lib/persistenz/', dependencyTypesNot: ['type-only'] },
    },
    {
      // Keine Ausnahmen (siehe Commit-Historie für die frühere, sehr
      // ausführlich begründete pathNot-Liste – der Cluster
      // persistenz/gesetz+markierungen+lib/import ist strukturell aufgelöst,
      // nicht mehr nur formal umgangen): jede zirkuläre Kette soll den Build
      // sofort stoppen. Reine Typimporte zählen auch innerhalb der Kette nicht.
      name: 'no-circular',
      severity: 'error',
      comment:
        'Zirkuläre Importe erschweren Nachvollziehbarkeit und können zu Init-Reihenfolge-Bugs führen.',
      from: {},
      to: {
        circular: true,
        dependencyTypesNot: ['type-only'],
        viaOnly: { dependencyTypesNot: ['type-only'] },
      },
    },
    {
      name: 'no-orphans',
      severity: 'warn',
      comment:
        'Modul wird von nirgends importiert. Kann ein legitimer Einstiegspunkt sein (dann hier in path.ignore ergänzen) oder totes Gewicht.',
      from: {
        orphan: true,
        pathNot: [
          '\\.test\\.ts$',
          '\\.d\\.ts$',
          'src/main\\.tsx$',
          'src/desktop/components/ziehvorschau/ziehvorschau\\.start\\.ts$',
          'src/test/setupNode\\.ts$',
          'vite\\.config\\.ts$',
          'vitest\\.config\\.ts$',
          'scripts/.*\\.ts$',
          // Werkzeugkonfiguration: wird vom Werkzeug (Stryker) geladen, nicht importiert.
          '^scripts/werkzeuge/mutation/stryker\\.config\\.mjs$',
        ],
      },
      to: {},
    },
    {
      name: 'darstellung-importiert-nicht-aus-import-pipeline',
      severity: 'error',
      comment:
        'Die Darstellungs-Pipeline (GesetzesXML → gesetzesXMLParser.ts → GesetzDarstellung) arbeitet ' +
        'ausschließlich auf dem bereits persistierten GesetzesXML und darf nichts aus der Import-Pipeline ' +
        'referenzieren – sonst ist die Trennung über die Disk-Grenze nur noch Dokumentation, keine echte Grenze mehr.',
      from: { path: ['^src/lib/darstellung'] },
      to: { path: ['^src/lib/import'] },
    },
    // "Nur Indexdatei darf von außen genutzt werden"-Regeln für alle Module des
    // Modulbestands (eingetragene externe und automatisch erkannte interne). Bewusst nötige Direktimporte sind dort als
    // einzelne Quell-Ziel-Kanten mit ihrer Begründung definiert.
    ...modulRegeln(modulliste, direktimporte),
    // Module unter <fachbereich>/intern/ nur innerhalb des Fachbereichs (Fachbereiche aus dem Dateibaum).
    ...fachbereichRegeln(fachbereiche, direktimporte),
    ...typzugangRegeln(fachbereiche),
    {
      name: 'tauri-path-nur-in-pfadhelfern',
      severity: 'error',
      comment:
        'Datenordner-Auflösung bleibt in plattform/datenordner, Dateizugriffe in appDatenZugriff; Ressourcen- und Exportpfade verwenden ausschließlich die eingeschränkten Plattformhelfer.',
      from: {
        pathNot: [
          '^src/lib/persistenz/kern/dateizugriff/appDatenZugriff\\.ts$',
          '^src/lib/plattform/dateipfade\\.ts$',
          '^src/lib/plattform/datenordner\\.ts$',
        ],
      },
      to: { path: '^node_modules/@tauri-apps/api/path\\.(?:js|mjs|cjs|d\\.ts)$' },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
    doNotFollow: { path: 'node_modules' },
    exclude: {
      path: ['^src-tauri/', '^src/test/setupNode\\.ts$'],
    },
  },
};
