// normVorschau.tsx
// Eigenständige Vorschau einer einzelnen Norm mit dem tatsächlichen Normrenderer,
// ohne Ansichtssteuerung, Markierungen, Verlauf oder fachlichen Aktivzustand.
// Der Aktivzeiger wird rein visuell über einen lokalen Einklappkontext gezeigt.

import { useMemo } from 'react';
import type { NormDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import {
  useTextDarstellungsModell,
  TextDarstellungsRahmen,
} from '@/components/gesetzestextansicht/text-darstellung/text-darstellung.index';
import {
  EinklappCtx,
  type EinklappState,
} from '@/components/gesetzestextansicht/Gesetzestextansicht.context';
import { berechneMaxTextBreite } from '@/components/gesetzestextansicht/Gesetzestextansicht.layout';
import type { NormVorschauProps } from '@/components/gesetzestextansicht/Gesetzestextansicht.types';
import { NormBlock } from './normBlock';
import { TextSpalte } from './Gesetzestextansicht.bausteine';

const LEER: ReadonlySet<string> = new Set();
const nichtsTun = () => {};

function vorschauKontext(norm: NormDarstellung): EinklappState {
  return {
    eingeklappteUeberschriften: LEER,
    eingeklappteNormen: LEER,
    aktivesElementId: norm.id,
    ueberschriftArtigeNormIds: LEER,
    trennerVorIds: LEER,
    unterArtikelIds: LEER,
    onUeberschriftKlick: nichtsTun,
    onNormKlick: nichtsTun,
    onNormTextKlick: nichtsTun,
    klappChevronsSichtbar: false,
  };
}

export function NormVorschau({ norm, darstellung }: NormVorschauProps) {
  const modell = useTextDarstellungsModell(darstellung);
  const kontext = useMemo(() => vorschauKontext(norm), [norm]);
  return (
    // inert: keine Auswahl, kein Fokus, keine Klicks – reine Anzeige.
    <div inert style={{ width: '100%' }}>
      <TextDarstellungsRahmen modell={modell}>
        <EinklappCtx.Provider value={kontext}>
          <TextSpalte
            randInline={darstellung.randInline}
            maxTextBreite={
              darstellung.lesbareZeilenlaenge
                ? berechneMaxTextBreite(darstellung.maxTextSpalteBreite, darstellung.schriftgroesse)
                : 'none'
            }
          >
            <NormBlock
              norm={norm}
              schrift={darstellung.schriftgroesse}
              satzNeuZeile={darstellung.satzNeuZeile}
            />
          </TextSpalte>
        </EinklappCtx.Provider>
      </TextDarstellungsRahmen>
    </div>
  );
}
