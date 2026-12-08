// GesetzestextVorschau.tsx
// Live-Vorschau der Gesetzestextdarstellung mit einer fiktiven Beispielnorm.
// Rendert über den tatsächlichen Normrenderer der Gesetzestextansicht; keine
// Nutzerdaten, kein Verlauf, kein fachlicher Aktivzustand. Volle verfügbare Breite,
// begrenzt nur durch die eingestellten Textränder und die lesbare Zeilenlänge.

import { NormVorschau } from '@/components/gesetzestextansicht/gesetzestextansicht.index';
import type { NormDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { Plattformart } from '@/lib/plattform/plattformart';
import {
  gesetzestextDarstellung,
  type GesetzestextPraeferenzen,
} from '@/lib/stil/gesetzTextDarstellung';

const satz = (zahl: number, text: string) => ({
  id: `vorschau-satz-${zahl}`,
  zahl,
  text,
  eintraege: [],
});

/** Fiktive Norm; der erste Satz bricht auf dem Handy natürlich um, der zweite ist deutlich kürzer. */
const BEISPIELNORM: NormDarstellung = {
  art: 'normal',
  id: 'einstellungen-vorschau-norm',
  xmlId: 'einstellungen-vorschau-norm',
  bezeichnung: '§ 1',
  titel: 'Allgemeine Vorschriften',
  absaetze: [
    {
      id: 'vorschau-absatz',
      saetze: [
        satz(
          1,
          'Die zuständige Behörde trifft die erforderlichen Maßnahmen zur Durchführung dieses Gesetzes.',
        ),
        satz(2, 'Sie wahrt die Verhältnismäßigkeit.'),
      ],
    },
  ],
};

interface GesetzestextVorschauProps {
  praeferenzen: GesetzestextPraeferenzen;
  plattformart: Plattformart;
}

export function GesetzestextVorschau({ praeferenzen, plattformart }: GesetzestextVorschauProps) {
  return (
    <div data-gesetzestext-vorschau>
      <NormVorschau
        norm={BEISPIELNORM}
        darstellung={gesetzestextDarstellung(praeferenzen, plattformart)}
      />
    </div>
  );
}
