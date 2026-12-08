// TastaturOption.tsx
// Mobile-spezifischer Teil der Kategorie „Erweitert“: Auswahl der Tastatur mit
// Erklärung des gewählten Modus. Ohne ausdrückliche Wahl zeigt die Hülle den
// wirksamen Geräte-Standard an (siehe mobileTastaturModus.ts).

import type { ReactElement } from 'react';
import {
  MOBILE_TASTATUR_MODI,
  type MobileTastaturModus,
} from '@/lib/einstellungen/einstellungen.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import {
  EinstellungenSelect,
  EinstellungenZeile,
} from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';

/** Erweiterte Optionen der mobilen Einstellungen. */
export interface MobileErweitertOptionen {
  art: 'mobile';
  /** Wirksamer Tastaturmodus (ausdrückliche Wahl oder Geräte-Standard). */
  tastaturModus: MobileTastaturModus;
  onTastaturModusAendern: (wert: MobileTastaturModus) => void;
}

const TASTATUR_OPTIONEN: Record<MobileTastaturModus, { beschriftung: string; erklaerung: string }> =
  {
    system: {
      beschriftung: 'Systemtastatur',
      erklaerung: 'Für alle Eingaben wird die Systemtastatur verwendet.',
    },
    normeingaben: {
      beschriftung: 'LexLata-Tastatur für Normeingaben',
      erklaerung:
        'Die LexLata-Tastatur wird beim Öffnen von Gesetzen und bei Normverweisen verwendet. Für Kommentare und Volltextsuche wird die Systemtastatur verwendet.',
    },
    lexlata: {
      beschriftung: 'LexLata-Tastatur',
      erklaerung: 'Die LexLata-Tastatur wird auch für Kommentare und Volltextsuche verwendet.',
    },
  };

const tastaturOptionen: ReactElement[] = MOBILE_TASTATUR_MODI.map((wert) => (
  <TextAnzeige
    element="option"
    key={wert}
    value={wert}
    text={TASTATUR_OPTIONEN[wert].beschriftung}
  />
));

export function TastaturOption({
  optionen: { tastaturModus, onTastaturModusAendern },
}: {
  optionen: MobileErweitertOptionen;
}) {
  const textRollen = useTextRollen();
  const abstandRollen = useAbstandRollen();
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: abstandRollen.sehrKompakt,
        marginTop: abstandRollen.abschnitt,
      }}
    >
      <EinstellungenZeile
        marginTop={0}
        label={
          <TextAnzeige
            element="label"
            htmlFor="mobile-tastatur-modus"
            style={textRollen.standardtext}
            text="Tastatur"
          />
        }
      >
        <EinstellungenSelect
          id="mobile-tastatur-modus"
          aria-describedby="mobile-tastatur-erklaerung"
          value={tastaturModus}
          onChange={(e) => {
            const option = MOBILE_TASTATUR_MODI.find((wert) => wert === e.target.value);
            if (option) onTastaturModusAendern(option);
          }}
        >
          {tastaturOptionen}
        </EinstellungenSelect>
      </EinstellungenZeile>
      <TextAnzeige
        element="div"
        id="mobile-tastatur-erklaerung"
        style={textRollen.hinweistext}
        text={TASTATUR_OPTIONEN[tastaturModus].erklaerung}
      />
    </div>
  );
}
