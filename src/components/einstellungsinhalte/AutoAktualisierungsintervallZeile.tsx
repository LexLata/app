// Gemeinsame Intervallauswahl für automatische Gesetzesaktualisierungen.
import type { ReactElement } from 'react';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import type { AutoAktualisierungsIntervall } from '@/lib/einstellungen/einstellungen.index';
import {
  EinstellungenSelect,
  EinstellungenZeile,
} from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';

const INTERVALL_OPTIONEN: { wert: AutoAktualisierungsIntervall; label: string }[] = [
  { wert: 'taeglich', label: 'Täglich' },
  { wert: 'woechentlich', label: 'Wöchentlich' },
  { wert: 'zweiwoechentlich', label: 'Zweiwöchentlich' },
  { wert: 'nie', label: 'Nie' },
];

const optionen: ReactElement[] = INTERVALL_OPTIONEN.map(({ wert, label }) => (
  <TextAnzeige element="option" key={wert} value={wert} text={label} />
));

export function AutoAktualisierungsintervallZeile({
  id,
  wert,
  onAendern,
}: {
  id: string;
  wert: AutoAktualisierungsIntervall;
  onAendern: (wert: AutoAktualisierungsIntervall) => void;
}) {
  const textRollen = useTextRollen();
  return (
    <EinstellungenZeile
      marginTop={0}
      label={
        <TextAnzeige
          element="label"
          htmlFor={id}
          style={textRollen.standardtext}
          text="Gesetze automatisch aktualisieren"
        />
      }
    >
      <EinstellungenSelect
        id={id}
        value={wert}
        onChange={(e) => {
          const option = INTERVALL_OPTIONEN.find(({ wert }) => wert === e.target.value);
          if (option) onAendern(option.wert);
        }}
      >
        {optionen}
      </EinstellungenSelect>
    </EinstellungenZeile>
  );
}
