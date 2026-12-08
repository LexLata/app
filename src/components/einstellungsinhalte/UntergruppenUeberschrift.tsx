// UntergruppenUeberschrift.tsx
// Überschrift einer visuellen Untergruppe innerhalb einer Einstellungskategorie
// (z. B. Markierungen, Seitenleisten); kein eigener Sprungmarken-Eintrag.

import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';

export function UntergruppenUeberschrift({ text }: { text: string }) {
  const textRollen = useTextRollen();
  const abstandRollen = useAbstandRollen();
  return (
    <TextAnzeige
      element="div"
      style={{
        ...textRollen.abschnittsUeberschrift,
        paddingBottom: abstandRollen.sehrKompakt,
        marginTop: abstandRollen.abschnitt,
      }}
      text={text}
    />
  );
}
