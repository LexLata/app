// gesetzTextScreenTestprops.ts
// Neutrale Bedienaktionen und leere Sammlungen für isolierte Textansichtstests.
import type { Markierungsaktionen } from '@/hooks/markierungen/aktionskern/aktionskern.index';
import type { GesetzestextPraeferenzen } from '@/lib/stil/gesetzTextDarstellung';

/** Mobile Standardwerte der gemeinsamen Textpräferenzen, einzelne Werte abweichend. */
export function textpraeferenzen(
  abweichend: Partial<GesetzestextPraeferenzen> = {},
): GesetzestextPraeferenzen {
  return {
    schriftgroesse: 13,
    schriftart: 'sans',
    zeilenabstand: 1.2,
    satzNeuZeile: true,
    blocksatz: true,
    silbentrennung: true,
    randbreite: 'normal',
    strukturKontextLeisteGroesse: 'normal',
    lesbareZeilenlaenge: true,
    lesbareZeilenlaengeBreite: 'normal',
    ...abweichend,
  };
}

const neutraleMarkierungsaktionen: Markierungsaktionen = {
  markieren: async () => {},
  loeschen: async () => {},
  rueckgaengig: async () => undefined,
  wiederholen: async () => undefined,
  uebernimmBestaetigteAktion: () => {},
  verfuegbarkeit: () => ({ kannRueckgaengig: false, kannWiederholen: false }),
};

export const GESETZ_TEXT_SCREEN_TESTPROPS = {
  onOeffnenAnzeigen: () => {},
  onMenueOeffnen: () => {},
  onGesetzesinformationOeffnen: () => {},
  onFavoritenOeffnen: () => {},
  onLesezeichenOeffnen: () => {},
  onAusgewaehlteGesetzeOeffnen: () => {},
  istAusgewaehltesGesetz: false,
  lesezeichen: [],
  favoritenVersion: 0,
  onVerweisZiel: () => {},
  onAktivierung: () => {},
  onBedienung: () => {},
  verlaufPfeile: { kannZurueck: false, kannVorwaerts: false },
  navigiereImVerlauf: () => {},
  markierungsaktionen: neutraleMarkierungsaktionen,
  markierungenDeaktiviert: false,
  textDarstellung: textpraeferenzen(),
};
