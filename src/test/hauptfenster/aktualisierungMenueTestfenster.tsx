// Verbindet die produktiven Fensteraktionen mit einer beobachtbaren Testansicht.
import { useEffect } from 'react';
import { menueUndTastenAktionenFuerTest } from '@/test/plattform/menueUndTastenAktionenFuerTest';
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';
import { useGesetzesschriftAktionen } from '@/desktop/hooks/eingabe/useGesetzesschriftAktionen';
import { useAktivesOverlay } from '@/desktop/hooks/fenster/useAktivesOverlay';
import { useGesetzAktualisierungMenue } from '@/desktop/hooks/eingabe/useGesetzAktualisierungMenue';
import { useMenueEvents } from '@/desktop/hooks/eingabe/useMenueEvents';
import {
  meldeGesetzOffenStatus,
  registriereMenuZustandAnfrageListener,
} from '@/desktop/lib/plattform/menu/menu.index';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';

const fenstermodule = {
  useGesetzAktualisierungMenue,
  useMenueEvents,
  useGesetzesschriftAktionen,
  meldeGesetzOffenStatus,
  registriereMenuZustandAnfrageListener,
  schriftgroesse: einstellungen.schriftgroesse,
};

export function AktualisierungMenueTestfenster({
  offen,
  bestand,
  info,
  eingefuehrt = true,
  module = fenstermodule,
}: {
  offen: Gesetzesreferenz | null;
  bestand: LesbarerSuchverzeichniseintrag[];
  info: (gesetze: GesetzDarstellung[]) => void;
  eingefuehrt?: boolean;
  module?: typeof fenstermodule;
}) {
  const overlay = useAktivesOverlay();
  const [groesse] = useEinstellung(module.schriftgroesse);
  const schriftAktionen = module.useGesetzesschriftAktionen();
  useEffect(() => module.meldeGesetzOffenStatus(!!offen), [module, offen]);
  useEffect(() => module.registriereMenuZustandAnfrageListener(() => {}), [module]);
  const { aktualisierungssteuerung, geoeffnetesGesetzAktualisieren } =
    module.useGesetzAktualisierungMenue({
      aktivesGesetz: offen,
      leseAktivesGesetz: () => offen,
      gesetze: bestand,
      einfuehrungAktiv: !eingefuehrt,
      beimVerlassenAnmelden: overlay.beimVerlassenAnmelden,
      istAnsichtSichtbar: () => overlay.leseAktivesOverlay() === 'aktualisieren',
      onInfoAktualisiert: info,
    });
  module.useMenueEvents({
    ...menueUndTastenAktionenFuerTest(),
    ...schriftAktionen,
    setAktivesOverlay: overlay.setAktivesOverlay,
    einfuehrungNeuStarten: () => {},
    einfuehrungAktiv: !eingefuehrt,
    einfuehrungTeilaktion: 0,
    geoeffnetesGesetzAktualisieren,
  });
  const { zeilen, abschluss, einzelnStarten, gesammeltStarten } = aktualisierungssteuerung;
  const [erstesGesetz] = bestand;
  return (
    <>
      <output data-overlay={overlay.aktivesOverlay} data-schriftgroesse={groesse}>
        {abschluss}
      </output>
      <button onClick={() => overlay.setAktivesOverlay(null)}>Schließen</button>
      {overlay.aktivesOverlay === 'aktualisieren' && (
        <>
          {erstesGesetz && <button onClick={() => einzelnStarten(erstesGesetz)}>Einzeln</button>}
          <button onClick={() => gesammeltStarten(bestand.slice(0, 1))}>Sammeln</button>
          {Object.values(zeilen).map((zeile, i) =>
            'laedt' in zeile ? (
              <button key={i} onClick={zeile.abbruch?.abbrechen}>
                {zeile.laedt.kurztitel} abbrechen
              </button>
            ) : (
              <output key={i}>{JSON.stringify(zeile)}</output>
            ),
          )}
        </>
      )}
    </>
  );
}
