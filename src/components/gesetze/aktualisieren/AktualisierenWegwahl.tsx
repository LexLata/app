// Wegwahl der Sammelaktion: Haken für die LexLata-Datenbank und Warnung vor vielen Direktabrufen.
import { Checkbox } from '@/components/bedienbausteine/checkbox/checkbox.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useTextRollen } from '@/hooks/stil/useTextRollen';

const DATENBANKWAHL = 'Wenn möglich über die LexLata-Datenbank aktualisieren';
const DIREKTWARNUNG =
  'Die Gesetze werden einzeln vollständig aus den Originalquellen abgerufen und verarbeitet. Dies kann längere Zeit dauern und belastet die Originalquellen sowie Ihr Gerät.';

export interface Datenbankwahl {
  ueberDatenbank: boolean;
  onChange: (ueberDatenbank: boolean) => void;
}

/** `datenbankwahl` undefined blendet den Haken aus; die Warnung bleibt davon unabhängig. */
export function AktualisierenWegwahl({
  datenbankwahl,
  direktwarnung,
  gesperrt,
}: {
  datenbankwahl?: Datenbankwahl;
  direktwarnung: boolean;
  gesperrt: boolean;
}) {
  const textRollen = useTextRollen();
  const abstandRollen = useAbstandRollen();
  return (
    <>
      {datenbankwahl ? (
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: abstandRollen.standard,
            ...textRollen.standardtext,
          }}
        >
          <Checkbox
            checked={datenbankwahl.ueberDatenbank}
            disabled={gesperrt}
            onChange={datenbankwahl.onChange}
          />
          <TextAnzeige text={DATENBANKWAHL} />
        </label>
      ) : null}
      {direktwarnung ? (
        <TextAnzeige
          element="div"
          style={{ ...textRollen.hinweistext, color: 'var(--akzent-warnung)' }}
          text={DIREKTWARNUNG}
        />
      ) : null}
    </>
  );
}
