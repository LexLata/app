// @vitest-environment jsdom
// MobileEinstellungenOverlay.test.tsx
// Prüft Optionen und Erklärtexte der mobilen Einstellungen (ohne alte Vorschau) sowie
// den Bearbeitungs- und Abschlussvertrag: Änderungen wirken zunächst nur im
// Overlay (einschließlich lokaler UI-Größe), werden erst beim freigegebenen
// Schließen gebündelt gespeichert und bei Speicherfehlern mit Meldung erhalten.
// Das bestätigte Zurücksetzen wird vorgemerkt und erst beim Schließen ausgeführt.
import { act, useLayoutEffect, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, assert, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { holePlattform } from '@/lib/plattform/tauriHelpers';
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useMobileEinstellungen } from '@/mobile/useMobileEinstellungen';
import { useTextDarstellung } from '@/hooks/einstellungen/useTextDarstellung';
import { UiGroesseProvider } from '@/hooks/einstellungen/UiGroesseProvider';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import type { MobileGeraeteklasse } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { MobileEinstellungenOverlay } from './MobileEinstellungenOverlay';
import { MobileOverlayHost } from '@/mobile/overlay/MobileOverlayHost';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import {
  useOverlaySteuerung,
  type OverlaySteuerung,
} from '@/mobile/overlay/stapel/useOverlaySteuerung';

const mocks = vi.hoisted(() => ({ confirm: vi.fn(), loeschen: vi.fn() }));
// Native Bestätigung und Datenordner sind externe Grenzen.
vi.mock('@tauri-apps/plugin-dialog', () => ({ confirm: mocks.confirm }));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
vi.mock('@/lib/persistenz/kern/kern.index', async (original) => ({
  ...(await original<typeof import('@/lib/persistenz/kern/kern.index')>()),
  appDatenLoeschen: mocks.loeschen,
  appDatenSchreiben: async () => {},
  mitDateiSperre: async (_pfad: string, aktion: (token: string) => Promise<unknown>) =>
    aktion('test'),
}));

const DARSTELLUNG = { einstellungen: 'vollbild', andere: 'vollbild' } as const;
let steuerung: OverlaySteuerung<keyof typeof DARSTELLUNG>;

/** Bestätigte Werte außerhalb des Overlays wie in der übrigen App. */
function AeussererVerbraucher() {
  const bestaetigt = useMobileEinstellungen(null);
  const text = useTextDarstellung();
  const faktor = useUiSkalierungsFaktor();
  return (
    <output
      data-schrift={text.schriftgroesse}
      data-rand={text.randbreite}
      data-faktor={faktor}
      data-deaktiviert={String(bestaetigt.markierungenDeaktiviert)}
    />
  );
}

function Pruefling({ geraeteklasse }: { geraeteklasse: MobileGeraeteklasse | null }) {
  const eigene = useOverlaySteuerung(DARSTELLUNG);
  useLayoutEffect(() => {
    steuerung = eigene;
  });
  return (
    <UiGroesseProvider plattformart="mobile">
      <AeussererVerbraucher />
      <MobileOverlayHost
        steuerung={eigene}
        rendereInhalt={(ebene): ReactElement =>
          ebene.art === 'einstellungen' ? (
            <MobileEinstellungenOverlay geraeteklasse={geraeteklasse} />
          ) : (
            <MobileOverlayRahmen titel="Andere">
              <TextAnzeige text="Andere Ebene" />
            </MobileOverlayRahmen>
          )
        }
      />
    </UiGroesseProvider>
  );
}

// Zurücksetzen und Standards folgen der tatsächlichen Plattformart.
beforeAll(async () => {
  await holePlattform();
});

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let geschrieben: string[];
let scheitert: Set<string>;
const setItem = Storage.prototype.setItem;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ addEventListener() {}, removeEventListener() {} }));
  // Textmessung der Vorschau über Canvas ist eine externe Grenze; jsdom bietet keinen Kontext.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  localStorage.clear();
  geschrieben = [];
  scheitert = new Set();
  mocks.confirm.mockReset().mockResolvedValue(true);
  mocks.loeschen.mockReset().mockResolvedValue(undefined);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    schluessel: string,
    wert: string,
  ) {
    if (scheitert.has(schluessel)) throw new Error('Speicher voll');
    geschrieben.push(`${schluessel}=${wert}`);
    setItem.call(this, schluessel, wert);
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function starte(geraeteklasse: MobileGeraeteklasse | null = null) {
  await act(async () => root.render(<Pruefling geraeteklasse={geraeteklasse} />));
  await oeffne();
}
const oeffne = () => act(async () => void steuerung.oeffne('einstellungen'));
const offen = () =>
  [...host.querySelectorAll<HTMLElement>('[data-overlay-art]:not([data-overlay-schliessend])')].map(
    (e) => e.dataset.overlayArt,
  );
const px = (wert: string | undefined) => parseFloat(wert ?? '');
const aussen = () => host.querySelector('output')?.dataset ?? fehlt();
function fehlt(): never {
  throw new Error('Element fehlt');
}
function element<T extends HTMLElement>(selektor: string): T {
  const gefunden = host.querySelector<T>(
    `[data-overlay-art="einstellungen"]:not([data-overlay-schliessend]) ${selektor}`,
  );
  return gefunden ?? fehlt();
}
async function waehle(selektor: string, wert: string) {
  const auswahl = element<HTMLSelectElement>(selektor);
  await act(async () => {
    auswahl.value = wert;
    auswahl.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
async function regler(wert: number) {
  const range = element<HTMLInputElement>('#schriftgroesse-slider');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
      range,
      String(wert),
    );
    range.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
function checkbox(text: string): HTMLInputElement {
  // Geschützte Leerzeichen der Textanzeige wie gewöhnliche vergleichen.
  const label = [...host.querySelectorAll('label')].find(
    (l) => l.textContent?.replace(/\s+/g, ' ') === text,
  );
  return label?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? fehlt();
}
const schriftgroesse = () => element<HTMLInputElement>('#schriftgroesse-slider').value;
const zurueck = () => act(async () => element<HTMLButtonElement>('[aria-label="Zurück"]').click());

it('zeigt Optionen und Erklärtexte, aber keine vereinfachte Vorschau mehr', async () => {
  await starte();
  expect(host.querySelector('.gesetz-text')).toBeNull();
  expect(host.textContent).not.toContain('Beispieltext');
  expect(host.textContent).toContain('Für alle Eingaben wird die Systemtastatur verwendet.');
  const range = element<HTMLInputElement>('#schriftgroesse-slider');
  expect([range.min, range.max, range.step]).toEqual(['10', '24', '1']);
  const optionen = (selektor: string) =>
    [...element<HTMLSelectElement>(selektor).options].map((o) => [
      o.value,
      o.textContent?.replace(/\s+/g, ' '),
    ]);
  expect(optionen('#ui-groesse-select')).toEqual([
    ['klein', 'Klein'],
    ['normal', 'Normal'],
    ['gross', 'Groß'],
  ]);
  expect(element('label[for="ui-groesse-select"]').textContent).toBe('Größe der Bedienelemente');
  expect(optionen('#randbreite-select')).toEqual([
    ['schmal', 'Schmal'],
    ['normal', 'Normal'],
    ['breit', 'Breit'],
  ]);
  expect(optionen('#seitenleistengroesse-select').map(([, text]) => text)).toEqual([
    'Klein',
    'Normal',
    'Groß',
  ]);
  expect(host.textContent).toContain(
    'Bei wenig Platz wird die Seitenleiste automatisch verkleinert.',
  );
  expect(optionen('#mobile-tastatur-modus')).toEqual([
    ['system', 'Systemtastatur'],
    ['normeingaben', 'LexLata-Tastatur für Normeingaben'],
    ['lexlata', 'LexLata-Tastatur'],
  ]);
  expect(optionen('#datenbank-aktualisierung-select')).toEqual([
    ['nie', 'Nie'],
    ['stuendlich', 'Stündlich'],
    ['sechsstuendlich', 'Alle 6 Stunden'],
    ['taeglich', 'Täglich'],
    ['woechentlich', 'Wöchentlich'],
  ]);
  expect(element<HTMLSelectElement>('#datenbank-aktualisierung-select').value).toBe(
    'sechsstuendlich',
  );
  expect(optionen('#auto-aktualisierung-select')).toEqual([
    ['nie', 'Nie'],
    ['taeglich', 'Täglich'],
    ['woechentlich', 'Wöchentlich'],
    ['zweiwoechentlich', 'Alle zwei Wochen'],
  ]);
  expect(element<HTMLSelectElement>('#auto-aktualisierung-select').value).toBe('woechentlich');
  expect(checkbox('LexLata-Datenbank verwenden').checked).toBe(true);
  // Feste gemeinsame Palette, keine individuelle Farbwahl.
  expect(host.querySelector('input[type="color"]')).toBeNull();
  expect(host.textContent).toContain('Kopieren von Zitaten');
  await act(async () => checkbox('Abkürzungen nutzen (Abs., Nr., S., lit., UAbs.)').click());
  // Abhängige Optionen wie am Desktop nur bei aktiven Abkürzungen.
  expect(host.textContent).not.toContain('Abkürzungen ohne Punkt');
});

it('wirkt Änderungen nur im Overlay und übernimmt beim Schließen genau einmal die Endwerte', async () => {
  await starte();
  const titel = () => element<HTMLElement>('h1');
  expect(px(titel().style.fontSize)).toBe(17);
  expect(px(element<HTMLElement>('[aria-label="Zurück"]').style.width)).toBe(44);

  await regler(16);
  await regler(18);
  await waehle('#randbreite-select', 'breit');
  await waehle('#randbreite-select', 'normal'); // zurück zum Ausgangswert
  await waehle('#ui-groesse-select', 'gross');
  await waehle('#mobile-tastatur-modus', 'lexlata');
  const farbe = element<HTMLSelectElement>('#markierungsfarbe-select');
  const andereFarbe = [...farbe.options].map((o) => o.value).find((w) => w !== farbe.value);
  assert(andereFarbe);
  await waehle('#markierungsfarbe-select', andereFarbe);
  await act(async () => checkbox('Markierungen deaktivieren').click());

  // Bearbeitungswerte und lokale UI-Größe einschließlich Kopf reagieren sofort.
  expect(schriftgroesse()).toBe('18');
  expect(px(titel().style.fontSize)).toBe(20);
  expect(px(element<HTMLElement>('[aria-label="Zurück"]').style.width)).toBe(51);
  expect(px(element<HTMLElement>('input[type="range"]').style.height)).toBe(51);
  expect(px(checkbox('Seitenleiste links anzeigen').closest('label')?.style.minHeight)).toBe(51);
  expect(host.textContent).toContain('Die LexLata-Tastatur wird auch für Kommentare');
  // Übrige App bleibt bei bestätigten Werten; nichts gespeichert oder gemeldet.
  expect(aussen()).toMatchObject({
    schrift: '13',
    rand: 'normal',
    faktor: '1',
    deaktiviert: 'false',
  });
  expect(document.documentElement.getAttribute('data-markierungsfarbe')).not.toBe(andereFarbe);
  expect(geschrieben).toEqual([]);

  await zurueck();
  expect(offen()).toEqual([]);
  expect([...geschrieben].sort()).toEqual(
    [
      'lexlata.schriftgroesse=18',
      'lexlata.uiGroesse=gross',
      'lexlata.mobile.tastaturModus=lexlata',
      `lexlata.markierungsfarbe=${andereFarbe}`,
      'lexlata.markierungenDeaktiviert=true',
    ].sort(),
  );
  expect(aussen()).toMatchObject({ schrift: '18', faktor: '1.15', deaktiviert: 'true' });
  expect(document.documentElement.getAttribute('data-markierungsfarbe')).toBe(andereFarbe);

  // Wieder öffnen und Neustart lesen die bestätigten Werte.
  await oeffne();
  expect(element<HTMLSelectElement>('#ui-groesse-select').value).toBe('gross');
  expect(schriftgroesse()).toBe('18');
  await act(async () => root.unmount());
  root = createRoot(host);
  await starte();
  expect(element<HTMLSelectElement>('#mobile-tastatur-modus').value).toBe('lexlata');
  expect(px(element<HTMLElement>('h1').style.fontSize)).toBe(20);
});

it('schließt unverändert oder nach Rückkehr zum Ausgangswert ohne Schreibvorgang', async () => {
  await starte();
  await zurueck();
  await oeffne();
  await regler(20);
  await regler(13); // mobiler Standard
  await act(async () => void steuerung.schliesseOberste());
  expect(offen()).toEqual([]);
  expect(geschrieben).toEqual([]);
});

it('speichert nicht bei Überdeckung, Hintergrundwechsel oder Aushängen ohne Schließen', async () => {
  await starte();
  await regler(19);
  await act(async () => void steuerung.oeffne('andere'));
  await act(async () => document.dispatchEvent(new Event('visibilitychange')));
  await act(async () => void steuerung.schliesseOberste());
  expect(offen()).toEqual(['einstellungen']);
  expect(schriftgroesse()).toBe('19');
  expect(geschrieben).toEqual([]);
  await act(async () => root.unmount());
  root = createRoot(host);
  expect(geschrieben).toEqual([]);
});

it('hält bei Speicherfehler offen, erhält Eingabe und Meldung und schreibt beim Wiederholen nur Ausstehendes', async () => {
  await starte();
  await regler(20);
  await waehle('#randbreite-select', 'breit');
  scheitert.add('lexlata.randbreite');
  await zurueck();
  await zurueck(); // Wiederholter Versuch, solange der Speicher scheitert
  expect(offen()).toEqual(['einstellungen']);
  expect(element('[role="alert"]').textContent).toContain(
    'Ein Teil der Einstellungen wurde gespeichert',
  );
  expect(element<HTMLSelectElement>('#randbreite-select').value).toBe('breit');
  expect(schriftgroesse()).toBe('20');
  // Bestätigter Teil gilt bereits und wird nicht erneut geschrieben.
  expect(geschrieben).toEqual(['lexlata.schriftgroesse=20']);
  expect(aussen()).toMatchObject({ schrift: '20', rand: 'normal' });

  scheitert.clear();
  await zurueck();
  expect(offen()).toEqual([]);
  expect(geschrieben).toEqual(['lexlata.schriftgroesse=20', 'lexlata.randbreite=breit']);
  expect(aussen()).toMatchObject({ rand: 'breit' });
});

it('meldet einen vollständigen Speicherfehler lesbar', async () => {
  await starte();
  await regler(12);
  scheitert.add('lexlata.schriftgroesse');
  await zurueck();
  expect(element('[role="alert"]').textContent).toContain(
    'Die Einstellungen konnten nicht gespeichert werden.',
  );
  expect(offen()).toEqual(['einstellungen']);
});

it('führt extern bestätigte Werte nach, ohne sie beim Schließen zu überschreiben', async () => {
  await starte();
  await regler(21);
  await act(async () => void einstellungen.randbreite.schreibe('schmal'));
  await act(async () => void einstellungen.schriftgroesse.schreibe(11));
  geschrieben = [];
  expect(element<HTMLSelectElement>('#randbreite-select').value).toBe('schmal');
  // Ausdrücklich geänderter Wert bleibt die Bearbeitung.
  expect(schriftgroesse()).toBe('21');
  await zurueck();
  expect(geschrieben).toEqual(['lexlata.schriftgroesse=21']);
  expect(einstellungen.randbreite.lese()).toBe('schmal');
});

it('zeigt einen Scrollbereich mit Kategorien, Allgemein ohne App-Update-Suche und jedes Control einmal', async () => {
  await starte();
  expect(
    [...host.querySelectorAll('[data-overlay-art="einstellungen"] section')].map(
      (abschnitt) => abschnitt.firstElementChild?.textContent,
    ),
  ).toEqual(['Allgemein', 'Gesetzestext', 'Werkzeuge', 'Erweitert']);
  const allgemein = element('section');
  expect(
    [...allgemein.querySelectorAll('label')].map((label) =>
      label.textContent?.replace(/\s+/g, ' '),
    ),
  ).toEqual(['Farbschema', 'App-Akzentfarbe', 'Größe der Bedienelemente']);
  expect(host.textContent).not.toContain('Updates');
  const ids = [...host.querySelectorAll('[data-overlay-art="einstellungen"] select')].map(
    (s) => s.id,
  );
  expect(new Set(ids).size).toBe(ids.length);
  const scrollend = [
    ...host.querySelectorAll<HTMLElement>('[data-overlay-art="einstellungen"] *'),
  ].filter((e) => e.style.overflowY === 'auto');
  expect(scrollend).toHaveLength(1);
});

it.each([
  ['klein', 44],
  ['normal', 44],
  ['gross', 51],
] as const)(
  'wirkt Farbschema und App-Akzentfarbe bei UI-Größe %s nur lokal mit touchgerechten Controls',
  async (groesse, bedienflaeche) => {
    await starte();
    await waehle('#ui-groesse-select', groesse);
    await waehle('#farbschema-select', 'dunkel');
    await waehle('#app-akzentfarbe-select', 'rot');
    for (const id of ['#farbschema-select', '#app-akzentfarbe-select', '#ui-groesse-select'])
      expect(px(element<HTMLSelectElement>(id).style.minHeight)).toBe(bedienflaeche);
    expect(element('[data-farbbereich]').dataset).toMatchObject({
      farbschema: 'dunkel',
      appAkzent: 'rot',
    });
    expect(document.documentElement.dataset.appAkzent).not.toBe('rot');
    expect(geschrieben).toEqual([]);
    await zurueck();
    expect(geschrieben).toEqual(
      expect.arrayContaining(['lexlata.farbschema=dunkel', 'lexlata.appAkzentfarbe=rot']),
    );
    expect(einstellungen.uiGroesse.lese()).toBe(groesse);
  },
);

it('erhält Fokus und Scrollposition bei Änderung der UI-Größe', async () => {
  await starte();
  const scrollbereich = [
    ...host.querySelectorAll<HTMLElement>('[data-overlay-art="einstellungen"] *'),
  ].find((e) => e.style.overflowY === 'auto');
  assert(scrollbereich);
  const auswahl = element<HTMLSelectElement>('#ui-groesse-select');
  auswahl.focus();
  scrollbereich.scrollTop = 120;
  await waehle('#ui-groesse-select', 'gross');
  await waehle('#ui-groesse-select', 'klein');
  expect(element<HTMLSelectElement>('#ui-groesse-select')).toBe(auswahl);
  expect(document.activeElement).toBe(auswahl);
  expect(scrollbereich.scrollTop).toBe(120);
});

it('bearbeitet alle Gesetzestextoptionen nur lokal und übernimmt beim Schließen die Endwerte', async () => {
  await starte();
  const gesetzestext = element('#mobile-einstellungen-gesetzestext');
  expect(
    [...gesetzestext.querySelectorAll('label')].map((l) => l.textContent?.replace(/\s+/g, ' ')),
  ).toEqual([
    'Schriftgröße',
    'Schriftart',
    'Zeilenabstand',
    'Neue Zeile für jeden Satz',
    'Blocksatz',
    'Automatische Silbentrennung',
    'Lesbare Zeilenlänge',
    'Randbreite',
    'Größe der Kontextleiste',
    'Akzentfarbe für Gesetze',
  ]);
  // Gesetzestext-Controls nur in dieser Kategorie, jedes einmal.
  expect(host.querySelectorAll('#schriftgroesse-slider')).toHaveLength(1);
  const vorher = {
    satz: checkbox('Neue Zeile für jeden Satz').checked,
    block: checkbox('Blocksatz').checked,
    trennung: checkbox('Automatische Silbentrennung').checked,
    lesbar: checkbox('Lesbare Zeilenlänge').checked,
  };
  await regler(10);
  await regler(24);
  await waehle('#schriftart-select', 'serif');
  await waehle('#zeilenabstand-select', '1.8');
  await act(async () => checkbox('Neue Zeile für jeden Satz').click());
  await act(async () => checkbox('Blocksatz').click());
  await act(async () => checkbox('Automatische Silbentrennung').click());
  if (!vorher.lesbar) await act(async () => checkbox('Lesbare Zeilenlänge').click());
  await waehle('#zeilenlaenge-select', 'breit');
  await act(async () => checkbox('Lesbare Zeilenlänge').click());
  await waehle('#strukturleiste-select', 'gross');
  await waehle('#gesetzestext-akzent-select', 'rot');

  // Bearbeitete Werte sofort sichtbar; Breitenwahl gesperrt, Wert erhalten.
  expect(schriftgroesse()).toBe('24');
  expect(element<HTMLSelectElement>('#zeilenlaenge-select')).toMatchObject({
    disabled: true,
    value: 'breit',
  });
  expect(element('[data-farbbereich]').dataset.gesetzestextAkzent).toBe('rot');
  expect(geschrieben).toEqual([]);
  expect(aussen()).toMatchObject({ schrift: '13' });

  await zurueck();
  expect(offen()).toEqual([]);
  expect(aussen()).toMatchObject({ schrift: '24' });
  expect(einstellungen.schriftgroesse.lese()).toBe(24);
  expect(einstellungen.schriftart.lese()).toBe('serif');
  expect(einstellungen.zeilenabstand.lese()).toBe(1.8);
  expect(einstellungen.satzNeuZeile.lese()).toBe(!vorher.satz);
  expect(einstellungen.blocksatz.lese()).toBe(!vorher.block);
  expect(einstellungen.silbentrennung.lese()).toBe(!vorher.trennung);
  expect(einstellungen.lesbareZeilenlaenge.lese()).toBe(false);
  expect(einstellungen.lesbareZeilenlaengeBreite.lese()).toBe('breit');
  expect(einstellungen.strukturKontextLeisteGroesse.lese()).toBe('gross');
  expect(einstellungen.gesetzestextAkzentfarbe.lese()).toBe('rot');
  // Nur Endwerte, jeder Schlüssel genau einmal.
  const schluessel = geschrieben.map((eintrag) => eintrag.split('=')[0]);
  expect(new Set(schluessel).size).toBe(schluessel.length);
  expect(geschrieben).toContain('lexlata.schriftgroesse=24');
});

it('zeigt die Werkzeuge ohne Desktop-Seitenleistenoptionen und übernimmt sie erst beim Schließen', async () => {
  await starte();
  const werkzeuge = element<HTMLElement>('#mobile-einstellungen-werkzeuge');
  const text = werkzeuge.textContent ?? '';
  for (const ueberschrift of ['Markierungen', 'Seitenleiste', 'Kopieren von Zitaten']) {
    expect(text).toContain(ueberschrift);
  }
  expect(host.querySelector('#leisten-schriftgroesse-select')).toBeNull();
  expect(text).not.toContain('Tastenkürzel in Seitenleisten');
  expect(text).not.toContain('Leisten tauschen');
  for (const id of [
    'datenbank-aktualisierung-select',
    'auto-aktualisierung-select',
    'markierungsfarbe-select',
    'seitenleistengroesse-select',
  ]) {
    expect(host.querySelectorAll(`#${id}`)).toHaveLength(1);
  }
  expect(
    [...host.querySelectorAll('label')].filter(
      (l) => l.textContent === 'Seitenleiste links anzeigen',
    ),
  ).toHaveLength(1);

  await waehle('#auto-aktualisierung-select', 'taeglich');
  await waehle('#datenbank-aktualisierung-select', 'stuendlich');
  await act(async () => checkbox('LexLata-Datenbank verwenden').click());
  expect(element<HTMLSelectElement>('#datenbank-aktualisierung-select').disabled).toBe(true);
  await waehle('#seitenleistengroesse-select', '36');
  await waehle('#seitenleistengroesse-select', '56');
  await act(async () => checkbox('Seitenleiste links anzeigen').click());
  await act(async () => checkbox('Abkürzungen ohne Punkt (Abs statt Abs.)').click());
  await act(async () => checkbox('Absätze als römische Zahlen (Abs. 1 → I)').click());
  await act(async () => checkbox('Abkürzungen nutzen (Abs., Nr., S., lit., UAbs.)').click());
  expect(geschrieben).toEqual([]);

  await zurueck();
  expect([...geschrieben].sort()).toEqual(
    [
      'lexlata.direktAktualisierungsintervall=taeglich',
      'lexlata.datenbankAktualisierungsintervall=stuendlich',
      'lexlata.datenbankVerwenden=false',
      'lexlata.mobile.seitenleistenGroesse=56',
      'lexlata.mobile.seitenleisteLinks=true',
      'lexlata.zitatAbkuerzungenAktiv=false',
      'lexlata.zitatOhnePunkt=true',
      'lexlata.zitatRoemischeAbsaetze=true',
    ].sort(),
  );
});

const zuruecksetzenKnopf = () =>
  [
    ...element('#mobile-einstellungen-erweitert').querySelectorAll<HTMLButtonElement>('button'),
  ].find(
    (b) =>
      b.textContent === 'Alle Einstellungen zurücksetzen' ||
      b.textContent === 'Wird zurückgesetzt …',
  ) ?? fehlt();
const zuruecksetzen = () => act(async () => zuruecksetzenKnopf().click());

it('zeigt Erweitert mit Import-, EU- und Tastaturoptionen ohne Desktop-Optionen und übernimmt erst beim Schließen', async () => {
  await starte();
  const erweitert = element<HTMLElement>('#mobile-einstellungen-erweitert');
  expect([...erweitert.querySelectorAll('select')].map((auswahl) => auswahl.id)).toEqual([
    'import-taggen-select',
    'eu-fassung-select',
    'mobile-tastatur-modus',
  ]);
  expect(erweitert.textContent).toContain('Durchführungsrechtsakte');
  expect(erweitert.lastElementChild?.textContent).toContain('Alle Einstellungen zurücksetzen');
  for (const desktop of ['Minimalistischer Modus', 'Plattformfremde UI', 'Fenstertitelleiste'])
    expect(host.textContent).not.toContain(desktop);
  expect(
    element('#mobile-einstellungen-werkzeuge').querySelector('#mobile-tastatur-modus'),
  ).toBeNull();

  await waehle('#import-taggen-select', 'verweise');
  await waehle('#eu-fassung-select', 'original');
  await act(async () =>
    checkbox('Durchführungsrechtsakte in „Gesetz oder Norm öffnen“ anzeigen').click(),
  );
  expect(element('#mobile-einstellungen-erweitert').textContent).toContain(
    'Originaltext ohne spätere Änderungen.',
  );
  expect(geschrieben).toEqual([]);
  expect(einstellungen.euFassung.lese()).not.toBe('original');

  await zurueck();
  expect(einstellungen.nachbereitungBeiImport.lese()).toBe('verweise');
  expect(einstellungen.euFassung.lese()).toBe('original');
  expect(einstellungen.euDurchfuehrungsaktSuche.lese()).toBe(true);
});

it('behandelt die Wahl des Gerätestandards als keine eigene Tastaturwahl', async () => {
  const modus = () => element<HTMLSelectElement>('#mobile-tastatur-modus').value;
  await starte('handy');
  expect(modus()).toBe('normeingaben');
  await waehle('#mobile-tastatur-modus', 'system');
  await waehle('#mobile-tastatur-modus', 'normeingaben');
  await zurueck();
  expect(offen()).toEqual([]);
  expect(geschrieben).toEqual([]);

  // Nach vorgemerktem Zurücksetzen ebenso keine Folgeänderung.
  localStorage.setItem('lexlata.mobile.tastaturModus', 'lexlata');
  geschrieben = [];
  await oeffne();
  expect(modus()).toBe('lexlata');
  await zuruecksetzen();
  expect(modus()).toBe('normeingaben');
  await waehle('#mobile-tastatur-modus', 'system');
  await waehle('#mobile-tastatur-modus', 'normeingaben');
  await zurueck();
  expect(offen()).toEqual([]);
  expect(mocks.loeschen).toHaveBeenCalledOnce();
  expect(geschrieben).toEqual([]);
  expect(localStorage.getItem('lexlata.mobile.tastaturModus')).toBeNull();

  // Eine ausdrückliche Wahl hebt die Wahl des Gerätestandards wieder auf.
  localStorage.setItem('lexlata.mobile.tastaturModus', 'system');
  await oeffne();
  await waehle('#mobile-tastatur-modus', 'normeingaben');
  await zurueck();
  expect(einstellungen.tastaturModus.lese()).toBeNull();
});

it('lässt beim Abbrechen des Zurücksetzens Bearbeitung und Bestand unverändert', async () => {
  await starte();
  await regler(20);
  mocks.confirm.mockResolvedValueOnce(false);
  await zuruecksetzen();
  expect(mocks.confirm).toHaveBeenCalledExactlyOnceWith(
    'Wirklich alle Einstellungen auf die Standardwerte zurücksetzen?',
    expect.objectContaining({ title: 'Einstellungen zurücksetzen', okLabel: 'Zurücksetzen' }),
  );
  expect(element('#mobile-einstellungen-erweitert').textContent).toContain(
    'Setzt alle Einstellungen auf ihre Standardwerte zurück.',
  );
  expect(schriftgroesse()).toBe('20');
  await zurueck();
  expect(mocks.loeschen).not.toHaveBeenCalled();
  expect(geschrieben).toEqual(['lexlata.schriftgroesse=20']);
});

it('merkt das bestätigte Zurücksetzen vor und führt es beim Schließen mit den Folgeänderungen aus', async () => {
  localStorage.setItem('lexlata.randbreite', 'breit');
  localStorage.setItem('lexlata.schriftgroesse', '20');
  localStorage.setItem('lexlata.mobile.tastaturModus', 'lexlata');
  // Fachliche Daten außerhalb der Einstellungen bleiben unberührt.
  localStorage.setItem('lexlata.fachdaten-test', 'bleibt');
  geschrieben = [];
  await starte();
  await waehle('#ui-groesse-select', 'gross'); // wird durch die Bestätigung verworfen
  await zuruecksetzen();

  // Standards sofort im Overlay, Bestand und Backup unverändert.
  expect(element<HTMLSelectElement>('#randbreite-select').value).toBe('normal');
  expect(element<HTMLSelectElement>('#ui-groesse-select').value).toBe('normal');
  expect(schriftgroesse()).toBe('13');
  expect(localStorage.getItem('lexlata.randbreite')).toBe('breit');
  expect(aussen()).toMatchObject({ schrift: '20', rand: 'breit' });
  expect(mocks.loeschen).not.toHaveBeenCalled();

  await regler(18); // Folgeänderung auf Grundlage der Standards
  await waehle('#randbreite-select', 'schmal');
  await zuruecksetzen(); // erneute Bestätigung verwirft die Folgeänderungen
  expect(schriftgroesse()).toBe('13');
  await waehle('#randbreite-select', 'schmal');
  await waehle('#randbreite-select', 'normal'); // Rückkehr zum Standard: keine Folgeänderung
  await regler(17);

  await zurueck();
  expect(offen()).toEqual([]);
  expect(mocks.loeschen).toHaveBeenCalledOnce();
  expect(geschrieben).toEqual(['lexlata.schriftgroesse=17']);
  expect(localStorage.getItem('lexlata.randbreite')).toBeNull();
  expect(localStorage.getItem('lexlata.mobile.tastaturModus')).toBeNull();
  expect(localStorage.getItem('lexlata.fachdaten-test')).toBe('bleibt');
  expect(aussen()).toMatchObject({ schrift: '17', rand: 'normal', faktor: '1' });
});

it('hält bei Resetfehler offen und führt das Zurücksetzen bei der Wiederholung aus', async () => {
  localStorage.setItem('lexlata.randbreite', 'breit');
  geschrieben = [];
  await starte();
  await zuruecksetzen();
  await regler(18);
  mocks.loeschen.mockRejectedValueOnce(new Error('gesperrt'));
  await zurueck();
  expect(offen()).toEqual(['einstellungen']);
  expect(element('[role="alert"]').textContent).toContain(
    'Die Einstellungen konnten nicht zurückgesetzt werden',
  );
  expect(localStorage.getItem('lexlata.randbreite')).toBe('breit');
  expect(element<HTMLSelectElement>('#randbreite-select').value).toBe('normal');
  expect(schriftgroesse()).toBe('18');
  expect(geschrieben).toEqual([]);

  await zurueck();
  expect(offen()).toEqual([]);
  expect(mocks.loeschen).toHaveBeenCalledTimes(2);
  expect(localStorage.getItem('lexlata.randbreite')).toBeNull();
  expect(geschrieben).toEqual(['lexlata.schriftgroesse=18']);
});

it('sperrt die Bedienung, solange das Zurücksetzen beim Schließen läuft, und gibt sie nach Fehler frei', async () => {
  await starte();
  await zuruecksetzen();
  await regler(18);
  let scheitern: ((fehler: Error) => void) | undefined;
  mocks.loeschen.mockImplementationOnce(
    () => new Promise((_, reject) => void (scheitern = reject)),
  );
  await zurueck();
  assert(scheitern);
  const gesperrt = () => element('#schriftgroesse-slider').closest('[inert]') !== null;
  expect(gesperrt()).toBe(true);
  expect(element('#randbreite-select').closest('[inert]')).not.toBeNull();
  expect(zuruecksetzenKnopf().closest('[inert]')).not.toBeNull();
  expect(zuruecksetzenKnopf().textContent).toBe('Wird zurückgesetzt …');
  // Weitere Schließversuche starten kein zweites Zurücksetzen.
  await zurueck();
  await act(async () => void steuerung.zurueck());
  expect(mocks.loeschen).toHaveBeenCalledOnce();

  await act(async () => scheitern?.(new Error('gesperrt')));
  expect(offen()).toEqual(['einstellungen']);
  expect(element('[role="alert"]').textContent).toContain(
    'Die Einstellungen konnten nicht zurückgesetzt werden',
  );
  expect(gesperrt()).toBe(false);
  expect(schriftgroesse()).toBe('18');
});

it('führt nach bestätigtem Zurücksetzen und gescheiterter Folgeänderung das Zurücksetzen nicht erneut aus', async () => {
  localStorage.setItem('lexlata.randbreite', 'breit');
  geschrieben = [];
  await starte();
  await zuruecksetzen();
  await regler(18);
  await waehle('#randbreite-select', 'schmal');
  scheitert.add('lexlata.randbreite');
  await zurueck();
  await zurueck(); // konkurrierender bzw. wiederholter Versuch bei weiterem Fehler
  expect(offen()).toEqual(['einstellungen']);
  expect(element('[role="alert"]').textContent).toContain(
    'Ein Teil der Einstellungen wurde gespeichert',
  );
  expect(mocks.loeschen).toHaveBeenCalledOnce();
  expect(localStorage.getItem('lexlata.randbreite')).toBeNull();
  expect(element<HTMLSelectElement>('#randbreite-select').value).toBe('schmal');
  expect(aussen()).toMatchObject({ schrift: '18', rand: 'normal' });

  scheitert.clear();
  await zurueck();
  expect(offen()).toEqual([]);
  expect(mocks.loeschen).toHaveBeenCalledOnce();
  expect(geschrieben).toEqual(['lexlata.schriftgroesse=18', 'lexlata.randbreite=schmal']);
  // Neustart liest den bestätigten Endstand.
  await act(async () => root.unmount());
  root = createRoot(host);
  await starte();
  expect(element<HTMLSelectElement>('#randbreite-select').value).toBe('schmal');
  expect(schriftgroesse()).toBe('18');
});

// ---------------------------------------------------------------------------
// Live-Vorschau des Gesetzestexts (Plan 6 Phase 4)
// ---------------------------------------------------------------------------

const vorschau = () => element('[data-gesetzestext-vorschau]');
const vorschauSchrift = () =>
  px(vorschau().querySelector<HTMLElement>('.gt-klapp-zeile')?.style.fontSize);
/** Textspalte der Vorschau: trägt die Textränder. */
const vorschauSpalte = () => element('[data-gesetzestext-vorschau] > div > div > div');
const vorschauRand = () => vorschauSpalte().style.paddingInline;
/** Breitenbegrenzung (lesbare Zeilenlänge) innerhalb der Textränder. */
function vorschauBegrenzung() {
  const begrenzung = vorschauSpalte().firstElementChild;
  if (!(begrenzung instanceof HTMLElement)) fehlt();
  return begrenzung.style.maxWidth;
}

it('zeigt die Vorschau direkt unter der Überschrift Gesetzestext und keine zweite', async () => {
  await starte();
  const kategorie = element('#mobile-einstellungen-gesetzestext');
  expect(kategorie.children[0]?.textContent).toBe('Gesetzestext');
  expect(kategorie.children[1]).toBe(vorschau());
  // Oberhalb aller Controls, gewöhnlich im einen Scrollbereich (nicht sticky).
  expect(vorschau().compareDocumentPosition(element('#schriftgroesse-slider'))).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  expect(host.querySelectorAll('[data-gesetzestext-vorschau]')).toHaveLength(1);
  expect(vorschau().closest('[style*="sticky"]')).toBeNull();
});

it('wendet Zwischenwerte nur in der Vorschau an und übernimmt beim Schließen nur den Endwert', async () => {
  await starte();
  expect(vorschauSchrift()).toBe(13);
  expect(vorschauRand()).toBe('16px');
  for (const wert of [14, 18, 22, 20]) {
    await regler(wert);
    expect(vorschauSchrift()).toBe(wert);
  }
  await waehle('#randbreite-select', 'breit');
  expect(vorschauRand()).toBe('32px');
  await waehle('#gesetzestext-akzent-select', 'rot');
  expect(vorschau().closest('[data-farbbereich]')).toHaveProperty(
    'dataset.gesetzestextAkzent',
    'rot',
  );
  // Außerhalb weiterhin der bestätigte Stand, kein Schreibvorgang.
  expect(geschrieben).toEqual([]);
  expect(aussen()).toMatchObject({ schrift: '13', rand: 'normal' });

  await zurueck();
  expect(aussen()).toMatchObject({ schrift: '20', rand: 'breit' });
  expect(geschrieben.filter((e) => e.startsWith('lexlata.schriftgroesse='))).toEqual([
    'lexlata.schriftgroesse=20',
  ]);
  // Erneutes Öffnen zeigt die bestätigten Werte auch in der Vorschau.
  await oeffne();
  expect(vorschauSchrift()).toBe(20);
  expect(vorschauRand()).toBe('32px');
});

it('zeigt nach vorgemerktem Zurücksetzen sofort die Standards in der Vorschau', async () => {
  localStorage.setItem('lexlata.schriftgroesse', '20');
  localStorage.setItem('lexlata.randbreite', 'breit');
  await starte();
  expect(vorschauSchrift()).toBe(20);
  await zuruecksetzen();
  expect(vorschauSchrift()).toBe(13);
  expect(vorschauRand()).toBe('16px');
  expect(aussen()).toMatchObject({ schrift: '20', rand: 'breit' });
});

it('begrenzt die Vorschau nur durch lesbare Zeilenlänge und Ränder, nicht durch die Seitenleiste', async () => {
  await starte();
  // Standard: lesbare Zeilenlänge „Normal“ (600 px bei Schrift 15) bei mobiler Schrift 13.
  expect(vorschauBegrenzung()).toBe('520px');
  await waehle('#seitenleistengroesse-select', '56');
  await act(async () => checkbox('Seitenleiste links anzeigen').click());
  expect(vorschauBegrenzung()).toBe('520px');
  await waehle('#zeilenlaenge-select', 'breit');
  expect(vorschauBegrenzung()).toBe('650px');
  await act(async () => checkbox('Lesbare Zeilenlänge').click());
  expect(vorschauBegrenzung()).toBe('');
  // Textränder genau einmal und nach der Randbreite.
  expect(vorschauRand()).toBe('16px');
  await waehle('#randbreite-select', 'schmal');
  expect(vorschauRand()).toBe('8px');
  expect(geschrieben).toEqual([]);
});
