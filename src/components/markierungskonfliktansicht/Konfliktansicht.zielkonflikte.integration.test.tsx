// @vitest-environment jsdom
// Zielkonflikte mit echtem Import, Prüfqueue und Speicherung über die Interfaces der
// Konfliktansicht. Das Desktop-Fenster prüft
// desktop/components/hilfsfenster/markierungskonflikte/MarkierungskonfliktFenster.zielkonflikte.integration.test.tsx.
import { bezeichnungAusgangsstelle } from '@/lib/domain/app/ausgangsstelle';
import { verweisKopfzeile } from './konfliktTexte';
import { zeilenVonEintrag } from './MarkierungskonfliktFenster.helpers';
import { konfliktansichtTestAufbau } from '@/test/markierungen/konfliktansichtTestAufbau';
import { act } from 'react';
import { assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';

const dom = domTestWurzel();
const { m, pfad, module, knopf, abwarten, textNormal, zeile } = konfliktansichtTestAufbau(dom);
const netz = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: netz.fetch }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ confirm: async () => true }));

/**
 * Liste und Aktionsseitenleiste derselben Konfliktansicht, wie ein Fenster sie zusammensetzt.
 * Nach vi.resetModules dynamisch geladen, damit sie dieselben Modulinstanzen wie der Aufbau nutzt.
 */
async function ladeKonfliktansicht() {
  const { Konfliktaktioneninhalt, Konfliktlisteninhalt, useKonfliktansicht } =
    await import('./markierungskonfliktansicht.index');
  const { useGeladeneGesetze } = await import('@/hooks/gesetz-laden/useGeladeneGesetze');
  return function Konfliktansicht() {
    const bestand = useGeladeneGesetze({ fenstertyp: 'hilfsfenster' });
    const ansicht = useKonfliktansicht(true);
    return (
      <>
        <Konfliktlisteninhalt ansicht={ansicht} />
        <Konfliktaktioneninhalt
          ansicht={ansicht}
          bereich="seitenleiste"
          offen
          ladeGesetz={bestand?.ladeGesetz}
          darfAktionStarten={() => true}
          onKonfliktDetail={() => {}}
          verweisBearbeiten={async () => {}}
        />
      </>
    );
  };
}

it('berechnet eine alte gemischte Konfliktdatei neu und speichert schemafähige getrennte Zielkonflikte', async () => {
  m.dateien.set(
    'gesetze/GG_de-bund.xml',
    '<gesetz><infos><kurztitel>GG</kurztitel><langtitel>Grundgesetz</langtitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="art10"><bezeichnung>Art. 10</bezeichnung><titel>Neu</titel></norm></inhalt></gesetz>',
  );
  // Im bisherigen Format verdrängte „fehlt“ die veränderten Ziele desselben Gesetzes.
  const alt = m.dateien
    .get('markierungskonflikte.xml')!
    .replaceAll('ziel-gesetz-fehlt', 'ziel-norm-fehlt');
  expect(alt).toContain('ziel-norm-fehlt');
  expect(alt).not.toContain('ziel-norm-unpassend');
  m.dateien.set('markierungskonflikte.xml', alt);
  await module.markierungen.pruefeAlleMarkierungen(() => {});
  const neu = m.dateien.get('markierungskonflikte.xml')!;
  expect(neu).not.toBe(alt);
  const dokument = new DOMParser().parseFromString(neu, 'application/xml');
  expect([...dokument.querySelectorAll('konflikt')].map((k) => k.getAttribute('typ'))).toEqual([
    'ziel-norm-unpassend',
    'ziel-norm-fehlt',
  ]);
  const { readFileSync } = await import('node:fs');
  const { validateXML } = await import('xmllint-wasm');
  expect(
    (
      await validateXML({
        xml: neu,
        schema: readFileSync('docs/schema/markierungskonflikte.rng', 'utf8'),
        extension: 'relaxng',
      })
    ).valid,
  ).toBe(true);
});

async function importiereOriginalbeispiele() {
  const { konfliktBeispielReihenfolge, leseKonfliktBeispiel, leseKonfliktMatrix } =
    await import('@/test/markierungen/markierungskonfliktBeispiele');
  const { loeseImportKonflikt } = await import('@/lib/import-export/import-export.index');
  const { importierePfade } = await import('@/test/import/dateiImportTesthilfe');
  const { anzahlMarkierungskonflikte } = await import('./MarkierungskonfliktFenster.helpers');
  m.dateien.delete(pfad);
  m.dateien.delete('gesetze/BGB_de-bund.xml');
  const meldungen: unknown[] = [];
  for (const name of konfliktBeispielReihenfolge) {
    const importpfad = `/beispiele/${name}`;
    m.dateien.set(importpfad, leseKonfliktBeispiel(name));
    const ergebnis = await importierePfade([importpfad]);
    expect(ergebnis.fehler, name).toEqual([]);
    expect(ergebnis.konflikte, name).toEqual([]);
    expect(ergebnis.berichtEintraege, name).toHaveLength(1);
  }
  await pruefeGespeicherteBeispiele();
  // Ersetzen statt Zusammenführen: eine abweichende gespeicherte Testmarkierung verschwindet.
  const mkhPfad = 'markierungen/MKH_de-bund-markierungen.xml';
  const vorher = m.dateien.get(mkhPfad);
  if (!vorher) throw new Error('MKH wurde nicht importiert');
  m.dateien.set(mkhPfad, vorher.replace('Prüfung pauschal 229 2', 'Testrest'));
  const wiederholung = await importierePfade(['/beispiele/mkh-markierungen.xml']);
  expect(wiederholung.konflikte).toHaveLength(1);
  const konflikt = wiederholung.konflikte[0];
  if (!konflikt) throw new Error('Ersetzen wurde nicht angeboten');
  await loeseImportKonflikt(konflikt, 'ersetzen');
  expect(m.dateien.get(mkhPfad)).not.toContain('Testrest');
  await module.markierungen.pruefeAlleMarkierungen((meldung) => meldungen.push(meldung));
  expect(meldungen).toEqual([]);
  const geladen = await module.markierungen.ladeMarkierungskonflikteFuerAnzeige((meldung) =>
    meldungen.push(meldung),
  );
  expect(meldungen).toEqual([]);
  pruefeMatrixSignatur(geladen.gesetze, leseKonfliktMatrix());
  expect(anzahlMarkierungskonflikte(geladen.gesetze)).toBe(70);
  return geladen;
}

// Zeitlimit nur als Abbruchgrenze; sechs echte Importe dauern unter Volllast länger.
it(
  'importiert die sechs Originaldateien in dokumentierter Reihenfolge und zeigt die vollständige Matrix',
  { timeout: 15_000 },
  async () => {
    const geladen = await importiereOriginalbeispiele();
    const Konfliktansicht = await ladeKonfliktansicht();
    await act(async () => dom.root.render(<Konfliktansicht />));
    await abwarten(() => expect(zeile('MKH')).toBeDefined());
    pruefeFensterzeilen(geladen.gesetze);
    const eintraege = geladen.gesetze.find(({ gesetz }) => gesetz.kurztitel === 'MKH')?.eintraege;
    if (!eintraege) throw new Error('Das importierte Beispiel MKH fehlt.');
    pruefeVorschauvarianten(eintraege);
    expect(textNormal(dom.host.textContent)).toContain('MKF: Gesetz nicht auf dem Gerät');
    await act(async () => zeile('MKN').click());
    expect(textNormal(dom.host.textContent)).toContain('Nichtamtliche Titel nicht auf dem Gerät');
  },
);

describe('Einzelaktionen des vollständig importierten Originalbestands', () => {
  let geladen: Awaited<ReturnType<typeof importiereOriginalbeispiele>>;
  beforeEach(async () => {
    // Frische native Dateien und echte Import-/Prüfabschlüsse je Aktionsfall.
    // Der eigenständige Importtest oben prüft weiterhin den vollständigen Ablauf;
    // hier ist der importierte Bestand die gemeinsame Eingabe der UI-Abnahmen.
    geladen = await importiereOriginalbeispiele();
  }, 30_000);
  const faelle = [
    { kurztitel: 'MKH', markierungstyp: 'unterstreichung', anzahl: 13 },
    { kurztitel: 'MKH', markierungstyp: 'hervorhebung', anzahl: 10 },
    { kurztitel: 'MKH', markierungstyp: 'kommentar', anzahl: 17 },
    { kurztitel: 'MKH', markierungstyp: 'verweismarkierung', anzahl: 28 },
    { kurztitel: 'MKN', markierungstyp: undefined, anzahl: 1 },
    { kurztitel: 'MKF', markierungstyp: undefined, anzahl: 1 },
  ] as const;
  for (const { kurztitel, markierungstyp, anzahl } of faelle) {
    it(
      `zeigt alle Einzelaktionen für '${kurztitel}' / '${markierungstyp}' (${anzahl} Konfliktzeilen)`,
      // Jede Auswahl löst eine echte Detailprüfung aus. Der Fall mit 28 Zeilen
      // braucht im parallelen Gesamtlauf mehr Zeit.
      { timeout: anzahl === 28 ? 45_000 : 30_000 },
      async () => {
        const Konfliktseitenleiste = (await import('./Konfliktseitenleiste')).Konfliktseitenleiste;
        async function auswahlRendern(
          auswahl: import('./MarkierungskonfliktFenster.helpers').Auswahl,
        ) {
          await act(async () =>
            dom.root.render(
              <Konfliktseitenleiste
                ladeGesetz={undefined}
                auswahl={auswahl}
                gesetze={geladen.gesetze}
                verknuepfungsMoeglichkeit={{ moeglich: true, fehler: null }}
                wirdGeladen={false}
                aktionsAbschlussOffen={false}
                onErfolgreicherImport={() => {}}
                onAlleGeprueft={async () => {}}
                verweisBearbeiten={async () => {}}
              />,
            ),
          );
        }
        const gruppe = geladen.gesetze.find((eintrag) => eintrag.gesetz.kurztitel === kurztitel);
        if (!gruppe) throw new Error(`Die importierte Gesetzgruppe ${kurztitel} fehlt`);
        if (!markierungstyp) {
          expect(anzahl).toBe(1);
          if (kurztitel === 'MKF') {
            expect(gruppe.fehlendesGesetz).toBe(true);
            await auswahlRendern({ art: 'datensatz', gesetz: gruppe.gesetz });
            expect(knopf('Markierungen löschen')).toBeDefined();
          } else {
            expect(gruppe.nichtamtlicheTitelXmlFehlt).toBe(true);
            await auswahlRendern({ art: 'nichtamtlicheTitelXmlFehlt', gesetz: gruppe.gesetz });
            expect(knopf('Markierungen nichtamtlicher Titel löschen')).toBeDefined();
          }
          return;
        }
        // Unabhängig anhand der dokumentierten Originalmatrix gezählte Zeilen:
        // keine Stichprobe; jede ursprüngliche Einzelaktionsprüfung bleibt erhalten.
        const eintraege = gruppe.eintraege.filter(
          (eintrag) => eintrag.markierungstyp === markierungstyp,
        );
        expect(eintraege.flatMap(zeilenVonEintrag)).toHaveLength(anzahl);
        for (const eintrag of eintraege) {
          for (const zeile of zeilenVonEintrag(eintrag)) {
            await auswahlRendern({ art: 'zeile', gesetz: gruppe.gesetz, eintrag, zeile });
            await pruefeEinzelaktionen(zeile);
          }
        }
      },
    );
  }
});

function pruefeMatrixSignatur(
  gruppen: import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index').AnzeigeGesetzKonflikte[],
  matrix: string[][],
) {
  for (const gruppe of gruppen) {
    const erwartet = matrix
      .filter((row) => row[1]?.startsWith(gruppe.gesetz.kurztitel + '-'))
      .flatMap((row) => row[6]?.split('; ') ?? [])
      .filter((art) => art !== 'keine Zeile');
    const vorhanden: string[] = gruppe.eintraege.flatMap(zeilenVonEintrag).map((z) => z.zeilenart);
    if (gruppe.fehlendesGesetz) vorhanden.push('gesetzFehlt');
    if (gruppe.nichtamtlicheTitelXmlFehlt) vorhanden.push('nichtamtlicheTitelXmlFehlt');
    expect(vorhanden.sort(), gruppe.gesetz.kurztitel).toEqual(erwartet.sort());
  }
  expect(
    new Set(gruppen.flatMap((g) => g.eintraege.flatMap(zeilenVonEintrag).map((z) => z.zeilenart))),
  ).toEqual(new Set(Object.keys(beispielZeilenarten)));
}
const beispielZeilenarten: Record<
  import('./MarkierungskonfliktFenster.helpers').KonfliktZeile['zeilenart'],
  true
> = {
  bezugstextFehltOderUnpassend: true,
  pauschalerBezugFehlt: true,
  pauschalerBezugUnpassend: true,
  ausgangsstelleNichtEindeutig: true,
  zielGesetzFehlt: true,
  zielNormFehlt: true,
  zielNormUnpassend: true,
  zielNormNichtEindeutig: true,
};

async function pruefeEinzelaktionen(
  zeile: import('./MarkierungskonfliktFenster.helpers').KonfliktZeile,
) {
  expect(knopf('Markierung löschen'), zeile.schluessel).toBeDefined();
  if (zeile.zeilenart === 'pauschalerBezugUnpassend')
    await vi.waitFor(() => expect(knopf('Mit aktueller Norm verknüpfen')).toBeDefined());
  if (zeile.zeilenart === 'zielGesetzFehlt') expect(knopf('Import aus dem Internet')).toBeDefined();
  const zielnorm = ['zielNormUnpassend', 'zielNormNichtEindeutig', 'zielNormFehlt'].includes(
    zeile.zeilenart,
  );
  if (zielnorm) {
    expect(knopf('Verweis bearbeiten')).toBeDefined();
    expect(
      knopf(zeile.verweisziele.length === 1 ? 'Verknüpfung entfernen' : 'Verknüpfungen entfernen'),
    ).toBeDefined();
    expect(!!knopf('Zielnorm öffnen')).toBe(
      zeile.zeilenart === 'zielNormUnpassend' && zeile.verweisziele.length === 1,
    );
  }
  if (
    [
      'zielNormFehlt',
      'zielNormNichtEindeutig',
      'ausgangsstelleNichtEindeutig',
      'pauschalerBezugFehlt',
      'bezugstextFehltOderUnpassend',
    ].includes(zeile.zeilenart)
  )
    expect(knopf('Mit aktueller Norm verknüpfen')).toBeUndefined();
}

function pruefeFensterzeilen(
  gruppen: import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index').AnzeigeGesetzKonflikte[],
) {
  for (const gruppe of gruppen)
    for (const eintrag of gruppe.eintraege)
      for (const z of zeilenVonEintrag(eintrag))
        expect(
          zeile(zeilenVonEintrag(eintrag).length > 1 ? z.vorschauPunkt : z.vorschau),
          z.schluessel,
        ).toBeDefined();
}

function pruefeVorschauvarianten(
  eintraege: import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index').AnzeigeKonfliktEintrag[],
) {
  const konfliktzeilen = eintraege.flatMap(zeilenVonEintrag);
  expect(konfliktzeilen).toHaveLength(68);
  const texte = konfliktzeilen.map((z) => z.vorschau + '\n' + z.erlaeuterung).join('\n');
  for (const text of [
    'Zielnorm verändert',
    'Zielnormen verändert',
    'Zielnorm nicht eindeutig',
    'Zielnormen nicht eindeutig',
    'Zielnorm fehlt',
    'Zielnormen fehlen',
    'Art. 229 § 2',
    'Teil 101',
    'Abs. 1 S. 1',
    'Abs. 1 UAbs. 1 S. 1 Nr. 1a lit. aa',
    'Abs. 2 S. 1 Nr. 3a S. 2',
    'Überschrift:',
  ])
    expect(texte, text).toContain(text);
  const einzelneZielzeile = eintraege.find(
    (e) => bezeichnungAusgangsstelle(e.ausgangsstelle) === '§ 40',
  );
  assert(einzelneZielzeile);
  expect(zeilenVonEintrag(einzelneZielzeile)).toHaveLength(1);
  const langwort = eintraege.find((e) => bezeichnungAusgangsstelle(e.ausgangsstelle) === '§ 91');
  assert(langwort?.bezugstext);
  expect(zeilenVonEintrag(langwort)[0]?.vorschau).toContain(`${langwort.bezugstext.slice(0, 30)}…`);
  const kombination = eintraege.find((e) => bezeichnungAusgangsstelle(e.ausgangsstelle) === '§ 86');
  assert(kombination);
  expect(zeilenVonEintrag(kombination)).toHaveLength(5);
  expect(verweisKopfzeile(kombination)).toContain('…');
  expect(
    konfliktzeilen.some(
      (z) =>
        z.vorschau.includes('…') && z.erlaeuterung.includes('mehreren Wörtern für die Kürzung'),
    ),
  ).toBe(true);
}

async function pruefeGespeicherteBeispiele() {
  const { leseKonfliktBeispiel } = await import('@/test/markierungen/markierungskonfliktBeispiele');
  const { ladeMarkierungen } = await import('@/lib/markierungen/eintrag/eintrag.index');
  for (const kurztitel of ['MKH', 'MKN', 'MKF']) {
    const referenz = { kurztitel, normgeber: 'de-bund' };
    const gespeichert = m.dateien.get(`markierungen/${kurztitel}_de-bund-markierungen.xml`);
    if (!gespeichert) throw new Error(`Importierte Markierungsdatei ${kurztitel} fehlt`);
    const gelesen = await ladeMarkierungen(referenz);
    const pfad = `markierungen/${kurztitel}_de-bund-markierungen.xml`;
    m.dateien.set(pfad, leseKonfliktBeispiel(`${kurztitel.toLowerCase()}-markierungen.xml`));
    const original = await ladeMarkierungen(referenz);
    m.dateien.set(pfad, gespeichert);
    expect(gelesen).toHaveLength(original.length);
    expect(gelesen).toEqual(expect.arrayContaining(original));
  }
}
