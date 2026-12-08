// MarkierungenAbschnitt.tsx
// Einstellungs-Untergruppe "Markierungen": Markierungsfarbe
// (MarkierungsfarbeAbschnitt.tsx) und "Markierungen deaktivieren".
// Teil von WerkzeugeAbschnitt (Desktop und Mobile); reine Darstellung, Werte kommen von außen
// (useMarkierungsfarbe, useMarkierungenDeaktiviert).

import { UntergruppenUeberschrift } from './UntergruppenUeberschrift';
import type { Farbwahl } from '@/lib/einstellungen/einstellungen.index';
import { MarkierungsfarbeAbschnitt } from './MarkierungsfarbeAbschnitt';
import { EinstellungenCheckboxZeile } from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';

interface MarkierungenAbschnittProps {
  markierungenDeaktiviert: boolean;
  onMarkierungenDeaktiviertAendern: (wert: boolean) => void;
  markierungsfarbe: Farbwahl;
  onMarkierungsfarbeAendern: (wert: Farbwahl) => void;
}

export function MarkierungenAbschnitt({
  markierungenDeaktiviert,
  onMarkierungenDeaktiviertAendern,
  markierungsfarbe,
  onMarkierungsfarbeAendern,
}: MarkierungenAbschnittProps) {
  return (
    <>
      <UntergruppenUeberschrift text="Markierungen" />
      <MarkierungsfarbeAbschnitt
        markierungsfarbe={markierungsfarbe}
        onMarkierungsfarbeAendern={onMarkierungsfarbeAendern}
      />
      <EinstellungenCheckboxZeile
        checked={markierungenDeaktiviert}
        onChange={onMarkierungenDeaktiviertAendern}
        text="Markierungen deaktivieren"
      />
    </>
  );
}
