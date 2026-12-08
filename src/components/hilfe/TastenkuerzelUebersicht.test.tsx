// @vitest-environment jsdom
import { act } from 'react';
import { expect, it } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { TastenkuerzelUebersicht } from './hilfe.index';

const dom = domTestWurzel();

it.each([
  [true, '⌘'],
  [false, 'Strg'],
])(
  'filtert die redaktionelle Auswahl und beschriftet Teilgruppen einzeln (Mac-Format: %s)',
  async (mac, modifikator) => {
    await act(async () =>
      dom.root.render(
        <TastenkuerzelUebersicht
          macModifikator={mac}
          mobileFreigabe={[
            'oeffnen',
            'oeffnen-paragraf',
            'scrollen-hoch',
            'ueberschrift-naechste',
            'verlauf-vor',
          ]}
        />,
      ),
    );
    expect([...dom.host.querySelectorAll('h2')].map((e) => e.textContent)).toEqual([
      'Gesetze & Suche',
      'Pfeiltasten',
    ]);
    expect(
      [...dom.host.querySelectorAll('[data-tastenkuerzel-ids]')].map((e) =>
        e.getAttribute('data-tastenkuerzel-ids'),
      ),
    ).toEqual(['oeffnen', 'verlauf-vor', 'ueberschrift-naechste']);
    expect(dom.host.querySelector('[data-tastenkuerzel-ids="oeffnen"] kbd')?.textContent).toContain(
      modifikator,
    );
    expect(
      dom.host.querySelector('[data-tastenkuerzel-ids="ueberschrift-naechste"] kbd')?.textContent,
    ).toContain(modifikator);
    expect(dom.host.textContent).not.toMatch(
      /Tab|zurück|vorherigen|Gesetzeskurzbefehle|Tastenkürzel in Seitenleisten/u,
    );
  },
);

it.each([
  [true, ['Volltextsuche', 'Export', 'Alle Lesezeichen löschen']],
  [false, ['Volltextsuche', 'Dateien exportieren…', 'Alle Lesezeichen löschen…']],
])(
  'verwendet die Aktionsbezeichnungen der jeweiligen Oberfläche (mobil: %s)',
  async (mobil, texte) => {
    const ids = ['volltext-suche', 'export', 'alle-lesezeichen-entfernen'];
    await act(async () =>
      dom.root.render(
        <TastenkuerzelUebersicht macModifikator={false} mobileFreigabe={mobil ? ids : undefined} />,
      ),
    );
    expect(
      ids.map((id) =>
        dom.host
          .querySelector(`[data-tastenkuerzel-ids="${id}"] > :first-child`)
          ?.textContent?.replaceAll('\u00a0', ' '),
      ),
    ).toEqual(texte);
  },
);

it.each([
  [true, undefined, ['⌘\u202f+', '⌘\u202f−', '⌘\u202f0']],
  [false, undefined, ['Strg++', 'Strg+−', 'Strg+0']],
  [false, ['oeffnen'], []],
] as const)(
  'zeigt die Gesetzesschrift-Kürzel ausschließlich auf Desktop',
  async (mac, mobileFreigabe, kuerzel) => {
    await act(async () =>
      dom.root.render(
        <TastenkuerzelUebersicht macModifikator={mac} mobileFreigabe={mobileFreigabe} />,
      ),
    );
    expect(
      [...dom.host.querySelectorAll('[data-tastenkuerzel-ids^="gesetzesschrift-"] kbd')].map(
        (element) => element.textContent,
      ),
    ).toEqual(kuerzel);
  },
);
