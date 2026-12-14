// Vollständige, jeweils frische Standard-Props für Verhaltenstests des Overlay-Hosts.
// Einzelne Tests ergänzen ausschließlich den für ihren Aufruf benötigten Kontext.
import type { Aktualisierungssteuerung } from '@/hooks/aktualisierung/aktualisierung.index';
import type { ComponentProps } from 'react';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { AppOverlayHost } from '@/desktop/components/hauptfenster/OverlayHost';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
import { findeGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import { vi } from 'vitest';

function aktualisierungUnerwartet(): never {
  throw new Error('Die Aktualisierungsansicht gehört nicht zu diesem Test.');
}

export const ungenutzteAktualisierungssteuerung: Aktualisierungssteuerung = {
  zeilen: {},
  laeuft: false,
  abschluss: null,
  ansichtGeschlossen: aktualisierungUnerwartet,
  einzelnStarten: aktualisierungUnerwartet,
  gesammeltStarten: aktualisierungUnerwartet,
  automatischStarten: aktualisierungUnerwartet,
  automatischenAbschlussAnzeigen: aktualisierungUnerwartet,
};

type Props = Omit<ComponentProps<typeof AppOverlayHost>, 'sucheingabe'> & {
  gesetze: GesetzDarstellung[];
};
export function appOverlayHostFixture(abweichungen: Partial<Props> = {}): Props {
  return {
    textDarstellung: {
      schriftgroesse: 19,
      silbentrennung: true,
      schriftart: 'serif',
      zeilenabstand: 1.5,
      blocksatz: false,
      satzNeuZeile: true,
    },
    aktivesOverlay: null,
    suchziel: null,
    onSchliessen: vi.fn(),
    gesetze: [],
    ladeGesetz: async (ref) => {
      const gesetz = findeGesetz(abweichungen.gesetze ?? [], ref);
      return gesetz ? { status: 'geladen', gesetz, befunde: [] } : { status: 'fehlt', befunde: [] };
    },
    suchverzeichnis: {
      eintraege: alsSuchverzeichniseintraege(abweichungen.gesetze ?? []),
      gelesen: true,
      wirdVorbereitet: false,
      wirdAktualisiert: false,
      vorbereitungsText: '',
    },
    aktiverTab: null,
    einklappZustandRef: { current: {} },
    gesetzeskurzbefehle: {},
    suchvorbelegung: '',
    verlauf: undefined,
    verlaufNavigieren: vi.fn(),
    gesetzesreferenzOeffnen: vi.fn(),
    minimalistischerModus: false,
    onSuchmodusWechseln: vi.fn(),
    onLoeschen: vi.fn(),
    onExportieren: vi.fn(),
    onUebersichtExportAktionAnmelden: vi.fn(),
    onDateienAbgelegt: vi.fn(),
    onGesetzeskurzbefehleGeaendert: vi.fn(),
    onNeuLadenNachImport: vi.fn(),
    aktualisierungssteuerung: ungenutzteAktualisierungssteuerung,
    onDateiImportSchliessen: vi.fn(),
    ...abweichungen,
    aktivesGesetz:
      abweichungen.aktivesGesetz ??
      (abweichungen.aktiverTab?.gesetzesreferenz
        ? findeGesetz(abweichungen.gesetze ?? [], abweichungen.aktiverTab.gesetzesreferenz)
        : undefined),
  };
}
