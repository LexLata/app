// Einstellungen-Backup: Timer, Dateisperre und konkurrierende Fenster mit gemeinsamem Bestand.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FARBSCHEMA_KEY,
  SCHRIFT_KEY,
  LETZTER_EXPORT_ORDNER_KEY,
  MOBILE_SEITENLEISTEN_GROESSE_KEY,
  MOBILE_SEITENLEISTE_LINKS_KEY,
  MOBILE_TASTATUR_MODUS_KEY,
} from '@/lib/einstellungen/speicherschluessel';

const io = vi.hoisted(() => ({
  schreiben: vi.fn(),
  loeschen: vi.fn(),
  melden: vi.fn(),
  sperre: vi.fn(),
  lesen: vi.fn(),
  existiert: vi.fn(),
  sichern: vi.fn(),
  plattform: vi.fn(),
}));
vi.mock('@/lib/persistenz/kern/kern.index', async (original) => ({
  ...(await original<typeof import('@/lib/persistenz/kern/kern.index')>()),
  EINSTELLUNGEN_ORDNER: 'einstellungen',
  appDatenSchreiben: io.schreiben,
  appDatenLoeschen: io.loeschen,
  meldePersistenzBefund: io.melden,
  mitDateiSperre: io.sperre,
  appDatenLesen: io.lesen,
  appDatenExistiert: io.existiert,
  sichereBeiUngueltigemInhalt: io.sichern,
}));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: io.plattform }));
const PFAD = 'einstellungen/einstellungen-backup.xml';
let datei: string | null;
let warteschlange: Promise<unknown>;
let ablauf: string[];
function angehalten() {
  let weiter!: () => void;
  const promise = new Promise<void>((resolve) => {
    weiter = resolve;
  });
  return { promise, weiter };
}
async function fenster(plattform: 'linux' | 'android' = 'linux') {
  vi.resetModules();
  io.plattform.mockReturnValue(plattform);
  const { holePlattform } = await import('@/lib/plattform/tauriHelpers');
  await holePlattform();
  return {
    backup: await import('./einstellungenBackup'),
    speicher: await import('./einstellungenSpeicher'),
  };
}
async function ausloesen(backup: Awaited<ReturnType<typeof fenster>>['backup']) {
  backup.meldeEinstellungenGeaendert(FARBSCHEMA_KEY);
  await vi.advanceTimersByTimeAsync(1000);
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  const werte = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => werte.get(key) ?? null,
    setItem: (key: string, wert: string) => werte.set(key, wert),
    removeItem: (key: string) => {
      ablauf.push('zuruecksetzen');
      werte.delete(key);
    },
  });
  datei = null;
  io.existiert.mockImplementation(async () => datei !== null);
  io.lesen.mockImplementation(async () => datei);
  io.sichern.mockImplementation(
    async (_pfad: string, xml: string | null, gueltig: (xml: string) => boolean) => {
      if (xml === null) return { status: 'fehlt' };
      if (gueltig(xml)) return { status: 'gueltig', inhalt: xml };
      datei = null;
      return { status: 'archiviert', sicherungspfad: 'archiv.xml' };
    },
  );
  warteschlange = Promise.resolve();
  ablauf = [];
  io.sperre.mockImplementation((pfad: string, aktion: (token: string) => Promise<unknown>) => {
    expect(pfad).toBe(PFAD);
    const lauf = warteschlange.then(async () => {
      ablauf.push('erwerben');
      try {
        return await aktion('token');
      } finally {
        ablauf.push('freigeben');
      }
    });
    warteschlange = lauf.catch(() => {});
    return lauf;
  });
  io.schreiben.mockImplementation(async (pfad: string, xml: string, token: string) => {
    expect([pfad, token]).toEqual([PFAD, 'token']);
    ablauf.push('schreiben');
    datei = xml;
  });
  io.loeschen.mockImplementation(async (pfad: string, token: string) => {
    expect([pfad, token]).toEqual([PFAD, 'token']);
    ablauf.push('loeschen');
    datei = null;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('fasst schnelle exportierbare Änderungen zu einem aktuellen XML zusammen', async () => {
  const { backup } = await fenster();
  localStorage.setItem(FARBSCHEMA_KEY, 'dunkel');
  backup.meldeEinstellungenGeaendert(FARBSCHEMA_KEY);
  await vi.advanceTimersByTimeAsync(600);
  localStorage.setItem(SCHRIFT_KEY, '16');
  backup.meldeEinstellungenGeaendert(SCHRIFT_KEY);
  await vi.advanceTimersByTimeAsync(999);
  expect(io.schreiben).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(io.schreiben).toHaveBeenCalledTimes(1);
  expect(datei).toContain('plattform="desktop"');
  expect(datei).toContain('<schriftgroesse>16</schriftgroesse>');
});
it.each([
  LETZTER_EXPORT_ORDNER_KEY,
  'lexlata.fenster',
  'lexlata.geschlosseneTabs',
  'lexlata.aktivierung',
  'lexlata.mobile.test',
])('ignoriert den nicht exportierbaren Schlüssel %s', async (key) => {
  const { backup } = await fenster();
  localStorage.setItem(key, 'wert');
  backup.meldeEinstellungenGeaendert(key);
  await vi.advanceTimersByTimeAsync(1000);
  expect(io.sperre).not.toHaveBeenCalled();
});
it('schreibt und löscht bei leerem Bestand nichts', async () => {
  const { backup } = await fenster();
  datei = 'letztes Backup';
  await ausloesen(backup);
  expect(io.schreiben).not.toHaveBeenCalled();
  expect(io.loeschen).not.toHaveBeenCalled();
  expect(datei).toBe('letztes Backup');
});
it('behält bei Schreibfehlern die Einstellung und meldet erst nach einem Erfolg erneut', async () => {
  const { backup } = await fenster();
  localStorage.setItem(FARBSCHEMA_KEY, 'dunkel');
  io.schreiben.mockRejectedValue(new Error('Platte voll'));
  await ausloesen(backup);
  await ausloesen(backup);
  expect(localStorage.getItem(FARBSCHEMA_KEY)).toBe('dunkel');
  expect(io.melden).toHaveBeenCalledTimes(1);
  io.schreiben.mockResolvedValueOnce(undefined);
  await ausloesen(backup);
  await ausloesen(backup);
  expect(io.melden).toHaveBeenCalledTimes(2);
});
it('führt Importänderungen dem Backup zu', async () => {
  const { speicher } = await fenster();
  await speicher.wendeEinstellungenXMLAn(XML.replace('dunkel', 'hell'));
  await vi.advanceTimersByTimeAsync(1000);
  expect(io.schreiben).toHaveBeenCalledTimes(1);
  expect(datei).toContain('<farbschema>hell</farbschema>');
});
it('löscht ein fehlendes Backup ohne Fehler und setzt unter derselben Sperre zurück', async () => {
  const { speicher } = await fenster();
  localStorage.setItem(FARBSCHEMA_KEY, 'dunkel');
  await expect(speicher.setzeEinstellungenZurueck()).resolves.toMatchObject({ erfolgreich: true });
  expect(ablauf[0]).toBe('erwerben');
  expect(ablauf[1]).toBe('loeschen');
  expect(ablauf.slice(2, -1).every((schritt) => schritt === 'zuruecksetzen')).toBe(true);
  expect(ablauf.at(-1)).toBe('freigeben');
  expect(localStorage.getItem(FARBSCHEMA_KEY)).toBeNull();
});
it.each(['sperre', 'loeschen'] as const)('bricht bei %s-Fehler unverändert ab', async (weg) => {
  const { speicher } = await fenster();
  localStorage.setItem(FARBSCHEMA_KEY, 'dunkel');
  datei = 'alt';
  io[weg].mockRejectedValueOnce(new Error('gesperrt'));
  await expect(speicher.setzeEinstellungenZurueck()).resolves.toEqual({
    erfolgreich: false,
    grund: 'backup',
  });
  expect(localStorage.getItem(FARBSCHEMA_KEY)).toBe('dunkel');
  expect(datei).toBe('alt');
});
it('verwirft den wartenden Timer desselben Fensters', async () => {
  const { backup, speicher } = await fenster();
  localStorage.setItem(FARBSCHEMA_KEY, 'dunkel');
  backup.meldeEinstellungenGeaendert(FARBSCHEMA_KEY);
  await speicher.setzeEinstellungenZurueck();
  await vi.advanceTimersByTimeAsync(1000);
  expect(io.sperre).toHaveBeenCalledTimes(1);
  expect(io.schreiben).not.toHaveBeenCalled();
});
describe.each([false, true])('Konkurrenz mit getrennten Fensterkontexten: %s', (getrennt) => {
  it.each(['schreiben-zuerst', 'zuruecksetzen-zuerst'] as const)(
    '%s liest erst unter der Sperre und hinterlässt keinen Altbestand',
    async (reihenfolge) => {
      const erstes = await fenster();
      const zweites = getrennt ? await fenster() : erstes;
      localStorage.setItem(FARBSCHEMA_KEY, 'dunkel');
      const halt = angehalten();
      let reset: Promise<unknown>;
      if (reihenfolge === 'schreiben-zuerst') {
        io.schreiben.mockImplementationOnce(async (_pfad: string, xml: string) => {
          await halt.promise;
          datei = xml;
          ablauf.push('schreiben');
        });
        await ausloesen(erstes.backup);
        expect(io.schreiben).toHaveBeenCalledTimes(1);
        reset = zweites.speicher.setzeEinstellungenZurueck();
        await Promise.resolve();
        expect(io.loeschen).not.toHaveBeenCalled();
      } else {
        io.loeschen.mockImplementationOnce(async () => {
          await halt.promise;
          datei = null;
          ablauf.push('loeschen');
        });
        reset = zweites.speicher.setzeEinstellungenZurueck();
        await Promise.resolve();
        await ausloesen(erstes.backup);
        expect(io.schreiben).not.toHaveBeenCalled();
      }
      halt.weiter();
      await reset;
      await warteschlange;
      expect(datei).toBeNull();
      expect(localStorage.getItem(FARBSCHEMA_KEY)).toBeNull();
      expect(ablauf.indexOf('schreiben') < ablauf.indexOf('loeschen')).toBe(true);
      localStorage.setItem(SCHRIFT_KEY, '18');
      await ausloesen(erstes.backup);
      expect(datei).toContain('<schriftgroesse>18</schriftgroesse>');
      expect(datei).not.toContain('<farbschema>');
    },
  );
});

it('erhält über loescheEinstellungenBackup die Sperre bis nach der synchronen Löschaktion', async () => {
  const { loescheEinstellungenBackup } = await import('./einstellungenBackup');
  await loescheEinstellungenBackup(() => {
    expect(ablauf).toEqual(['erwerben', 'loeschen']);
    ablauf.push('aktion');
  });
  expect(ablauf).toEqual(['erwerben', 'loeschen', 'aktion', 'freigeben']);
});

const XML =
  '<einstellungen version="1" plattform="desktop"><verarbeitungszeit>2026-10-16T12:00:00Z</verarbeitungszeit><farbschema>dunkel</farbschema></einstellungen>';
it('stellt ein geschriebenes Backup ohne erneutes Schreiben wieder her und nach Reset nicht mehr', async () => {
  const { backup, speicher } = await fenster();
  localStorage.setItem(FARBSCHEMA_KEY, 'dunkel');
  localStorage.setItem(SCHRIFT_KEY, '18');
  localStorage.setItem('lexlata.leistenTauschen', 'true');
  await ausloesen(backup);
  localStorage.removeItem(FARBSCHEMA_KEY);
  localStorage.removeItem(SCHRIFT_KEY);
  localStorage.removeItem('lexlata.leistenTauschen');
  expect(await backup.stelleEinstellungenAusBackupWiederHer()).toBe('wiederhergestellt');
  expect(localStorage.getItem(FARBSCHEMA_KEY)).toBe('dunkel');
  expect(localStorage.getItem(SCHRIFT_KEY)).toBe('18');
  expect(localStorage.getItem('lexlata.leistenTauschen')).toBe('true');
  await vi.advanceTimersByTimeAsync(2000);
  expect(io.schreiben).toHaveBeenCalledTimes(1);
  await speicher.setzeEinstellungenZurueck();
  expect(localStorage.getItem('lexlata.leistenTauschen')).toBeNull();
  const neu = await fenster();
  expect(await neu.backup.stelleEinstellungenAusBackupWiederHer()).toBe('nichts-zu-tun');
  expect(localStorage.getItem(FARBSCHEMA_KEY)).toBeNull();
});
it('behält vorhandene Einstellungen ohne Dateizugriff', async () => {
  const { backup } = await fenster();
  localStorage.setItem(FARBSCHEMA_KEY, 'hell');
  datei = XML;
  expect(await backup.stelleEinstellungenAusBackupWiederHer()).toBe('nichts-zu-tun');
  expect(io.lesen).not.toHaveBeenCalled();
  expect(localStorage.getItem(FARBSCHEMA_KEY)).toBe('hell');
});
it.each(['<defekt>', XML.replace('version="1"', 'version="2"')])(
  'archiviert ungültiges Backup und übernimmt nichts (%s)',
  async (xml) => {
    const { backup } = await fenster();
    datei = xml;
    expect(await backup.stelleEinstellungenAusBackupWiederHer()).toBe('nichts-zu-tun');
    expect(datei).toBeNull();
    expect(io.sichern).toHaveBeenCalled();
    expect(localStorage.getItem(FARBSCHEMA_KEY)).toBeNull();
  },
);
it('liefert bei Lesefehlern einen Fehler statt den Start abzubrechen', async () => {
  const { backup } = await fenster();
  datei = XML;
  io.lesen.mockRejectedValueOnce(new Error('Lesefehler'));
  expect(await backup.stelleEinstellungenAusBackupWiederHer()).toBe('fehler');
  expect(io.melden).toHaveBeenCalledWith(expect.objectContaining({ typ: 'fehler' }));
});

it.each(
  (await import('@/test/einstellungen/einstellungenBackupFaelle')).BACKUP_SCHEMA_FAELLE.filter(
    ([, , gueltig]) => !gueltig,
  ),
)('übernimmt den ungültigen Schemafall %s nicht', async (_name, xml) => {
  const { backup } = await fenster();
  datei = xml;
  expect(await backup.stelleEinstellungenAusBackupWiederHer()).toBe('nichts-zu-tun');
  expect(localStorage.getItem(FARBSCHEMA_KEY)).toBeNull();
  expect(io.schreiben).not.toHaveBeenCalled();
});
it('übernimmt namensräumliche Erweiterungen nicht als bekannte Einstellungen', async () => {
  const { backup } = await fenster();
  datei = XML.replace(
    '<farbschema>dunkel</farbschema>',
    '<farbschema xmlns="urn:erweiterung">roh</farbschema>',
  );
  expect(await backup.stelleEinstellungenAusBackupWiederHer()).toBe('nichts-zu-tun');
  expect(localStorage.getItem(FARBSCHEMA_KEY)).toBeNull();
});

it('meldet Fehler gedrosselt und Erfolg lokal; Abmelden erhält den bisherigen Standardweg', async () => {
  const { backup } = await fenster();
  const melden = vi.fn();
  const abmelden = backup.registriereEinstellungenBackupMeldung(melden);
  localStorage.setItem(FARBSCHEMA_KEY, 'dunkel');
  io.schreiben.mockRejectedValue(new Error('voll'));
  await ausloesen(backup);
  await ausloesen(backup);
  expect(melden).toHaveBeenCalledTimes(1);
  expect(melden).toHaveBeenLastCalledWith(
    expect.stringContaining('Backup konnte nicht geschrieben werden'),
  );
  expect(io.melden).not.toHaveBeenCalled();
  io.schreiben.mockResolvedValueOnce(undefined);
  await ausloesen(backup);
  expect(melden).toHaveBeenLastCalledWith(undefined);
  abmelden();
  await ausloesen(backup);
  expect(io.melden).toHaveBeenCalledTimes(1);
});
it('beeinflusst mit fehlerhaften Anzeigehandlern weder Schreibversuche noch die Fehlerdrosselung', async () => {
  const { backup } = await fenster();
  const handler = vi.fn(() => {
    throw new Error('Anzeige fehlgeschlagen');
  });
  const abmelden = backup.registriereEinstellungenBackupMeldung(handler);
  localStorage.setItem(FARBSCHEMA_KEY, 'dunkel');
  try {
    await ausloesen(backup);
    expect(io.melden).not.toHaveBeenCalled();
    io.schreiben.mockRejectedValue(new Error('voll'));
    await ausloesen(backup);
    await ausloesen(backup);
    expect(handler).toHaveBeenCalledTimes(2);
    expect(handler).toHaveBeenLastCalledWith(expect.any(String));
    expect(io.schreiben).toHaveBeenCalledTimes(3);
  } finally {
    abmelden();
  }
});

it('stellt aus einem mobilen Backup nur plattformübergreifende Einstellungen wieder her', async () => {
  const { backup } = await fenster();
  datei = XML.replace('plattform="desktop"', 'plattform="mobile"').replace(
    '</einstellungen>',
    '<schriftgroesse>10</schriftgroesse><seitenleistenGroesse>56</seitenleistenGroesse></einstellungen>',
  );
  expect(await backup.stelleEinstellungenAusBackupWiederHer()).toBe('wiederhergestellt');
  expect(localStorage.getItem(FARBSCHEMA_KEY)).toBe('dunkel');
  expect(localStorage.getItem(SCHRIFT_KEY)).toBeNull();
  expect(localStorage.getItem('lexlata.mobile.seitenleistenGroesse')).toBeNull();
});

it('sichert mobile Einstellungen unter dem gemeinsamen Pfad und stellt sie erneut bereit', async () => {
  const { backup } = await fenster('android');
  const { einstellungen } = await import('./einstellungen.index');
  einstellungen.schriftgroesse.schreibe(10);
  einstellungen.seitenleistenGroesse.schreibe(56);
  einstellungen.seitenleisteLinks.schreibe(true);
  einstellungen.tastaturModus.schreibe('lexlata');
  await vi.advanceTimersByTimeAsync(1000);
  expect(io.schreiben).toHaveBeenCalledTimes(1);
  expect(datei).toContain('plattform="mobile"');
  expect(datei).toContain('<schriftgroesse>10</schriftgroesse>');
  expect(datei).toContain('<seitenleistenGroesse>56</seitenleistenGroesse>');
  expect(datei).toContain('<seitenleisteLinks>true</seitenleisteLinks>');
  expect(datei).toContain('<tastaturModus>lexlata</tastaturModus>');
  localStorage.removeItem(SCHRIFT_KEY);
  localStorage.removeItem(MOBILE_SEITENLEISTEN_GROESSE_KEY);
  localStorage.removeItem(MOBILE_SEITENLEISTE_LINKS_KEY);
  localStorage.removeItem(MOBILE_TASTATUR_MODUS_KEY);
  localStorage.setItem('lexlata.mobile.schriftgroesse', '20');
  localStorage.setItem('lexlata.mobile.randInline', '7');
  expect(await backup.stelleEinstellungenAusBackupWiederHer()).toBe('wiederhergestellt');
  expect(localStorage.getItem(SCHRIFT_KEY)).toBe('10');
  expect(localStorage.getItem(MOBILE_SEITENLEISTEN_GROESSE_KEY)).toBe('56');
  expect(localStorage.getItem(MOBILE_SEITENLEISTE_LINKS_KEY)).toBe('true');
  expect(localStorage.getItem(MOBILE_TASTATUR_MODUS_KEY)).toBe('lexlata');
  await vi.advanceTimersByTimeAsync(1000);
  expect(io.schreiben).toHaveBeenCalledTimes(1);
});

it('stellt aus einem Desktop-Backup auf Mobile nur plattformübergreifende Einstellungen wieder her', async () => {
  const { backup } = await fenster('android');
  datei = XML.replace(
    '</einstellungen>',
    '<schriftgroesse>16</schriftgroesse><leistenTauschen>true</leistenTauschen></einstellungen>',
  );
  expect(await backup.stelleEinstellungenAusBackupWiederHer()).toBe('wiederhergestellt');
  expect(localStorage.getItem(FARBSCHEMA_KEY)).toBe('dunkel');
  expect(localStorage.getItem(SCHRIFT_KEY)).toBeNull();
  expect(localStorage.getItem('lexlata.leistenTauschen')).toBeNull();
});

it('behandelt einen ungültigen aktuellen Wert als gesetzt, schreibt daraus aber kein leeres Backup', async () => {
  const { backup } = await fenster('android');
  localStorage.setItem(MOBILE_SEITENLEISTEN_GROESSE_KEY, '39');
  datei = XML;
  expect(await backup.stelleEinstellungenAusBackupWiederHer()).toBe('nichts-zu-tun');
  expect(io.lesen).not.toHaveBeenCalled();
  backup.meldeEinstellungenGeaendert(MOBILE_SEITENLEISTEN_GROESSE_KEY);
  await vi.advanceTimersByTimeAsync(1000);
  expect(io.schreiben).not.toHaveBeenCalled();
  expect(datei).toBe(XML);
});

it('meldet einen Fehler beim Lesen des Laufzeitbestands und belässt das Backup', async () => {
  const { backup } = await fenster('android');
  datei = XML;
  vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
    throw new Error('Zugriff verweigert');
  });
  expect(await backup.stelleEinstellungenAusBackupWiederHer()).toBe('fehler');
  expect(io.lesen).not.toHaveBeenCalled();
  await ausloesen(backup);
  expect(io.schreiben).not.toHaveBeenCalled();
  expect(datei).toBe(XML);
  expect(io.melden).toHaveBeenCalledTimes(2);
});

it('meldet Teilfortschritt beim Wiederherstellen mit tatsächlichem Schreibfehler im Laufzeitbestand', async () => {
  const { backup } = await fenster();
  datei = XML.replace('</einstellungen>', '<schriftgroesse>16</schriftgroesse></einstellungen>');
  const setzen = localStorage.setItem;
  vi.spyOn(localStorage, 'setItem').mockImplementation((key, wert) => {
    if (key === SCHRIFT_KEY) throw new Error('Zugriff verweigert');
    setzen(key, wert);
  });
  expect(await backup.stelleEinstellungenAusBackupWiederHer()).toBe('fehler');
  expect(io.melden).toHaveBeenCalledWith(
    expect.objectContaining({
      typ: 'fehler',
      aenderungsstand: 'teilweise',
    }),
  );
  expect(localStorage.getItem(FARBSCHEMA_KEY)).toBe('dunkel');
  expect(localStorage.getItem(SCHRIFT_KEY)).toBeNull();
});

it('beendet beim mobilen Reset auch den während der Backup-Löschung erfassten Importauftrag', async () => {
  const { speicher } = await fenster('android');
  const { einstellungen } = await import('./einstellungen.index');
  localStorage.setItem(LETZTER_EXPORT_ORDNER_KEY, '/export');
  for (const fremd of [
    'lexlata.leistenTauschen',
    'lexlata.mobile.randInline',
    'lexlata.aktivierung',
  ]) {
    localStorage.setItem(fremd, 'alt');
  }
  const halt = angehalten();
  io.loeschen.mockImplementationOnce(async () => {
    await halt.promise;
    datei = null;
  });
  const reset = speicher.setzeEinstellungenZurueck();
  await Promise.resolve();
  const folgelaufErfassen = vi.fn<(lauf: Promise<unknown>) => void>();
  const empfangen = Object.assign(vi.fn(), { folgelaufErfassen });
  const xml = XML.replace('plattform="desktop"', 'plattform="mobile"').replace(
    '</einstellungen>',
    '<schriftgroesse>10</schriftgroesse><seitenleistenGroesse>56</seitenleistenGroesse><seitenleisteLinks>true</seitenleisteLinks><tastaturModus>lexlata</tastaturModus></einstellungen>',
  );
  expect((await speicher.wendeEinstellungenXMLAn(xml, empfangen)).aenderungsstand).toBe(
    'vollstaendig',
  );
  halt.weiter();
  await expect(reset).resolves.toMatchObject({ erfolgreich: true });
  expect(folgelaufErfassen).toHaveBeenCalledTimes(1);
  await expect(folgelaufErfassen.mock.calls[0]?.[0]).resolves.toBeUndefined();
  expect(empfangen).toHaveBeenCalledWith(expect.objectContaining({ typ: 'warnung' }));
  expect(einstellungen.schriftgroesse.lese()).toBe(13);
  expect(einstellungen.seitenleistenGroesse.lese()).toBe(44);
  expect(einstellungen.seitenleisteLinks.lese()).toBe(false);
  expect(localStorage.getItem(MOBILE_TASTATUR_MODUS_KEY)).toBeNull();
  expect(localStorage.getItem(LETZTER_EXPORT_ORDNER_KEY)).toBeNull();
  for (const fremd of [
    'lexlata.leistenTauschen',
    'lexlata.mobile.randInline',
    'lexlata.aktivierung',
  ]) {
    expect(localStorage.getItem(fremd)).toBe('alt');
  }
  await vi.advanceTimersByTimeAsync(1000);
  expect(io.schreiben).not.toHaveBeenCalled();
  expect(datei).toBeNull();
});
