// @vitest-environment jsdom
// einstellungsinhalte.anzeigen.test.tsx
// Prüft Textblätter, native Optionsbeschriftungen und unveränderte Bedienaktionen der
// Kategorien Gesetzestext, Werkzeuge und Erweitert.
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { GesetzestextAbschnitt } from './GesetzestextAbschnitt';
import { WerkzeugeAbschnitt } from './WerkzeugeAbschnitt';
import { ErweitertAbschnitt } from './ErweitertAbschnitt';

// Beschriftungen mit Abkürzungen, um den Schutz der Anzeige zu prüfen.
vi.mock('@/lib/einstellungen/einstellungen.index', async () => ({
  ...(await vi.importActual<object>('@/lib/einstellungen/einstellungen.index')),
  FARBWAHL_OPTIONEN: [
    { wert: 'blau', label: 'Art. 1 Abs. 1' },
    { wert: 'rot', label: '§ 2' },
  ],
}));

// Desktop-Bereiche bei Faktor 1, unabhängig von der Testumgebung.
vi.mock('@/hooks/einstellungen/useUiGroesse', async () => ({
  ...(await vi.importActual<object>('@/hooks/einstellungen/useUiGroesse')),
  useStilPlattformart: () => 'desktop',
  useUiSkalierungsFaktor: () => 1,
}));

type WerkzeugeProps = Parameters<typeof WerkzeugeAbschnitt>[0];

function werkzeugeProps(abweichend: Partial<WerkzeugeProps> = {}): WerkzeugeProps {
  return {
    autoAktualisierungsIntervall: 'woechentlich',
    onAutoAktualisierungsIntervallAendern: vi.fn(),
    markierungenDeaktiviert: false,
    onMarkierungenDeaktiviertAendern: vi.fn(),
    markierungsfarbe: 'blau',
    onMarkierungsfarbeAendern: vi.fn(),
    seitenleisten: {
      art: 'desktop',
      leistenTauschen: false,
      onLeistenTauschenAendern: vi.fn(),
      leistenSchriftgroesse: 13,
      onLeistenSchriftgroesseAendern: vi.fn(),
      seitenleistenTastenkuerzel: true,
      onSeitenleistenTastenkuerzelAendern: vi.fn(),
    },
    zitatAbkuerzungenAktiv: true,
    onZitatAbkuerzungenAktivAendern: vi.fn(),
    zitatOhnePunkt: false,
    onZitatOhnePunktAendern: vi.fn(),
    zitatRoemischeAbsaetze: false,
    onZitatRoemischeAbsaetzeAendern: vi.fn(),
    ...abweichend,
  };
}

function labelMitText(text: string) {
  return [...host.querySelectorAll('label')].find((label) => label.textContent === text)!;
}

const wurzel = domTestWurzel();
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  ({ host, root } = wurzel);
  // Im Dokument, damit Labelklicks die zugehörigen Controls bedienen.
  document.body.append(host);
});
afterEach(() => host.remove());

it('schützt die vollständige Zitat-Erklärung einschließlich römischer Kurzform und erhält Checkboxaktionen', async () => {
  const roemisch = vi.fn();
  const props = werkzeugeProps({ onZitatRoemischeAbsaetzeAendern: roemisch });
  await act(async () => root.render(<WerkzeugeAbschnitt {...props} />));
  const erklaerung = host.lastElementChild!.lastElementChild!;
  expect(erklaerung.textContent).toBe(
    'Z.\u00a0B. „§\u00a0433 Abs.\u00a01 S.\u00a01" → „§\u00a0433 I\u00a01".',
  );
  const gruppen = [...erklaerung.querySelectorAll('span')]
    .filter((span) => span.style.whiteSpace === 'nowrap')
    .map((span) => span.textContent);
  expect(gruppen).toEqual(
    expect.arrayContaining(['„§\u00a0433', 'Abs.\u00a01', 'S.\u00a01"', 'I\u00a01".']),
  );
  const roemischLabel = labelMitText('Absätze als römische Zahlen (Abs.\u00a01 → I)');
  await act(async () => roemischLabel.click());
  expect(roemisch).toHaveBeenCalledExactlyOnceWith(true);
  const anzahl = host.querySelectorAll('input').length;
  await act(async () =>
    root.render(<WerkzeugeAbschnitt {...props} zitatAbkuerzungenAktiv={false} />),
  );
  expect(host.querySelectorAll('input')).toHaveLength(anzahl - 2);
});

it('erhält Seitenleistenwerte und Markierungsfarbe samt geschützter Art.-Anzeige und Bedienung', async () => {
  const schrift = vi.fn();
  const hinweise = vi.fn();
  const farbe = vi.fn();
  const basis = werkzeugeProps();
  await act(async () =>
    root.render(
      <WerkzeugeAbschnitt
        {...basis}
        onMarkierungsfarbeAendern={farbe}
        seitenleisten={{
          art: 'desktop',
          leistenTauschen: false,
          onLeistenTauschenAendern: vi.fn(),
          leistenSchriftgroesse: 13,
          onLeistenSchriftgroesseAendern: schrift,
          seitenleistenTastenkuerzel: true,
          onSeitenleistenTastenkuerzelAendern: hinweise,
        }}
      />,
    ),
  );
  const select = host.querySelector<HTMLSelectElement>('#leisten-schriftgroesse-select')!;
  expect(select.value).toBe('13');
  expect([...select.options].map((option) => [option.value, option.textContent])).toEqual(
    [10, 11, 12, 13, 14, 16, 18].map((wert) => [String(wert), String(wert)]),
  );
  const markierung = host.querySelector<HTMLSelectElement>('#markierungsfarbe-select')!;
  expect(markierung.value).toBe('blau');
  expect(markierung.options[0]!.textContent).toBe('Art.\u00a01 Abs.\u00a01');
  expect(labelMitText('Schriftgröße Seitenleisten').control?.id).toBe(
    'leisten-schriftgroesse-select',
  );
  expect(labelMitText('Markierungsfarbe').control?.id).toBe('markierungsfarbe-select');
  await act(async () => {
    select.value = '18';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    labelMitText('Tastenkürzel in Seitenleisten aktivieren').click();
    markierung.value = 'rot';
    markierung.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(schrift).toHaveBeenCalledExactlyOnceWith(18);
  expect(hinweise).toHaveBeenCalledExactlyOnceWith(false);
  expect(farbe).toHaveBeenCalledExactlyOnceWith('rot');
});

it('erhält Gesetzestextwerte, Regleranzeige, Labelklick und gesperrte Auswahlelemente', async () => {
  const breite = vi.fn();
  const laenge = vi.fn();
  const props = {
    schriftgroesse: 17,
    onSchriftgroesseAendern: vi.fn(),
    schriftart: 'serif' as const,
    onSchriftartAendern: vi.fn(),
    zeilenabstand: 1.4,
    onZeilenabstandAendern: vi.fn(),
    satzNeuZeile: true,
    onSatzNeuZeileAendern: vi.fn(),
    blocksatz: true,
    onBlocksatzAendern: vi.fn(),
    silbentrennung: false,
    onSilbentrennungAendern: vi.fn(),
    randbreite: 'breit' as const,
    onRandbreiteAendern: breite,
    lesbareZeilenlaenge: false,
    onLesbareZeilenlaengeAendern: laenge,
    lesbareZeilenlaengeBreite: 'normal' as const,
    onLesbareZeilenlaengeBreiteAendern: vi.fn(),
    strukturKontextLeisteGroesse: 'klein' as const,
    onStrukturKontextLeisteGroesseAendern: vi.fn(),
    gesetzestextAkzentfarbe: 'blau' as const,
    onGesetzestextAkzentfarbeAendern: vi.fn(),
  };
  await act(async () => root.render(<GesetzestextAbschnitt {...props} />));
  expect(host.firstElementChild!.textContent).toBe('Schriftgröße17');
  const regler = host.querySelector<HTMLInputElement>('#schriftgroesse-slider')!;
  expect([regler.value, regler.min, regler.max, regler.step]).toEqual(['17', '11', '24', '1']);
  expect([...host.querySelectorAll('select')].map((select) => select.value)).toEqual([
    'serif',
    '1.4',
    'normal',
    'breit',
    'klein',
    'blau',
  ]);
  const zeilen = host.querySelector<HTMLSelectElement>('#zeilenlaenge-select')!;
  const akzent = host.querySelector<HTMLSelectElement>('#gesetzestext-akzent-select')!;
  expect(zeilen.disabled).toBe(true);
  expect(akzent.disabled).toBe(false);
  expect(host.textContent).not.toContain('Simples Farbformat');
  expect(akzent.options[0]!.textContent).toBe('Art.\u00a01 Abs.\u00a01');
  const label = [...host.querySelectorAll('label')].find(
    (item) => item.textContent === 'Lesbare Zeilenlänge',
  )!;
  expect(label.control?.getAttribute('type')).toBe('checkbox');
  const checkboxTexte = [...host.querySelectorAll('label')]
    .filter((item) => item.control?.getAttribute('type') === 'checkbox')
    .map((item) => item.textContent);
  expect(checkboxTexte.indexOf('Neue Zeile für jeden Satz')).toBe(
    checkboxTexte.indexOf('Blocksatz') - 1,
  );
  const satzLabel = [...host.querySelectorAll('label')].find(
    (item) => item.textContent === 'Neue Zeile für jeden Satz',
  );
  expect(satzLabel?.control).toHaveProperty('checked', true);
  await act(async () => satzLabel?.click());
  expect(props.onSatzNeuZeileAendern).toHaveBeenCalledExactlyOnceWith(false);
  await act(async () => {
    label.click();
    const rand = host.querySelector<HTMLSelectElement>('#randbreite-select')!;
    rand.value = 'schmal';
    rand.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(laenge).toHaveBeenCalledExactlyOnceWith(true);
  expect(breite).toHaveBeenCalledExactlyOnceWith('schmal');
  expect(props.randbreite).toBe('breit');
  await act(async () => root.render(<GesetzestextAbschnitt {...props} lesbareZeilenlaenge />));
  expect(zeilen.disabled).toBe(false);
  expect(akzent.disabled).toBe(false);
});

it('sichert vollständige Erweitert-Erklärungen und erhält Werte, Plattformvorschau und Zurücksetzen-Sperrung', async () => {
  const importAendern = vi.fn();
  const titelleiste = vi.fn();
  const zuruecksetzen = vi.fn();
  const props = {
    euFassung: 'konsolidiert' as const,
    onEuFassungAendern: vi.fn(),
    euDurchfuehrungsaktSuche: false,
    onEuDurchfuehrungsaktSucheAendern: vi.fn(),
    nachbereitungBeiImport: 'saetze-und-verweise' as const,
    onNachbereitungBeiImportAendern: importAendern,
    plattform: {
      art: 'desktop' as const,
      minimalistischerModus: false,
      onMinimalistischerModusAendern: vi.fn(),
      istLinux: false,
      linuxTitelleistenPraeferenz: 'eigene' as const,
      onLinuxTitelleistenPraeferenzAendern: titelleiste,
      plattformfremdeUiAnzeigen: true,
      onPlattformfremdeUiAnzeigenAendern: vi.fn(),
    },
    zuruecksetzenLaeuft: false,
    onZuruecksetzen: zuruecksetzen,
  };
  await act(async () => root.render(<ErweitertAbschnitt {...props} />));
  const gruppen = [...host.querySelectorAll('span')]
    .filter((span) => span.style.whiteSpace === 'nowrap')
    .map((span) => span.textContent);
  expect(gruppen).toEqual(expect.arrayContaining(['(z.\u00a0B.']));
  expect(gruppen.filter((text) => text === '(z.\u00a0B.')).toHaveLength(2);
  expect(host.textContent).toContain(' Auf dieser Plattform wirkungslos – nur zur Vorschau.');
  const euFassung = host.querySelector<HTMLSelectElement>('#eu-fassung-select')!;
  expect([...euFassung.options].map((option) => option.textContent)).toEqual([
    'Konsolidiert mit Erwägungsgründen',
    'Konsolidiert',
    'Originaltext',
  ]);
  expect(host.textContent).toContain(
    'Aktuellste verfügbare konsolidierte Fassung ohne Ergänzungen aus dem Originaltext.',
  );
  await act(async () => {
    euFassung.value = 'original';
    euFassung.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(props.onEuFassungAendern).toHaveBeenCalledExactlyOnceWith('original');
  await act(async () => root.render(<ErweitertAbschnitt {...props} euFassung="original" />));
  expect(host.textContent).toContain('Originaltext ohne spätere Änderungen.');
  await act(async () =>
    root.render(<ErweitertAbschnitt {...props} euFassung="konsolidiert-mit-erwaegungsgruenden" />),
  );
  expect(host.textContent).toContain(
    'Aktuellste verfügbare konsolidierte Fassung. Fehlende Erwägungsgründe werden aus dem Originaltext ergänzt.',
  );
  const select = host.querySelector<HTMLSelectElement>('#import-taggen-select')!;
  const leiste = host.querySelector<HTMLSelectElement>('#titelleiste-select')!;
  expect([select.value, leiste.value]).toEqual(['saetze-und-verweise', 'eigene']);
  expect([...host.querySelectorAll('label')].map((label) => label.control?.id)).toEqual([
    '',
    'import-taggen-select',
    'eu-fassung-select',
    '',
    '',
    'titelleiste-select',
  ]);
  const button = host.querySelector('button')!;
  await act(async () => {
    select.value = 'verweise';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    leiste.value = 'nativ';
    leiste.dispatchEvent(new Event('change', { bubbles: true }));
    button.click();
  });
  expect(importAendern).toHaveBeenCalledExactlyOnceWith('verweise');
  expect(titelleiste).toHaveBeenCalledExactlyOnceWith('nativ');
  expect(zuruecksetzen).toHaveBeenCalledTimes(1);
  expect(props.nachbereitungBeiImport).toBe('saetze-und-verweise');
  await act(async () => root.render(<ErweitertAbschnitt {...props} zuruecksetzenLaeuft />));
  expect(button.disabled).toBe(true);
  expect(button.textContent).toBe('Wird zurückgesetzt …');
  button.click();
  expect(zuruecksetzen).toHaveBeenCalledTimes(1);
  await act(async () =>
    root.render(
      <ErweitertAbschnitt
        {...props}
        plattform={{ ...props.plattform, plattformfremdeUiAnzeigen: false }}
      />,
    ),
  );
  expect(host.querySelector('#titelleiste-select')).toBeNull();
});

it.each([false, true])(
  'bindet Markierungscheckbox direkt an deaktiviert=%s und erhält die Werkzeugauswahl',
  async (deaktiviert) => {
    const intervall = vi.fn();
    const markierungen = vi.fn();
    await act(async () =>
      root.render(
        <WerkzeugeAbschnitt
          {...werkzeugeProps({
            onAutoAktualisierungsIntervallAendern: intervall,
            markierungenDeaktiviert: deaktiviert,
            onMarkierungenDeaktiviertAendern: markierungen,
          })}
        />,
      ),
    );
    const select = host.querySelector<HTMLSelectElement>('#auto-aktualisierung-select')!;
    expect(select.value).toBe('woechentlich');
    expect([...select.options].map((option) => [option.value, option.textContent])).toEqual([
      ['taeglich', 'Täglich'],
      ['woechentlich', 'Wöchentlich'],
      ['zweiwoechentlich', 'Zweiwöchentlich'],
      ['nie', 'Nie'],
    ]);
    expect(
      host.querySelector<HTMLSelectElement>('#markierungsfarbe-select')!.options[0]!.textContent,
    ).toBe('Art.\u00a01 Abs.\u00a01');
    const label = [...host.querySelectorAll('label')].find(
      (item) => item.textContent === 'Markierungen deaktivieren',
    )!;
    expect((label.control as HTMLInputElement).checked).toBe(deaktiviert);
    await act(async () => {
      select.value = 'nie';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      label.click();
    });
    expect(intervall).toHaveBeenCalledExactlyOnceWith('nie');
    expect(markierungen).toHaveBeenCalledExactlyOnceWith(!deaktiviert);
  },
);
