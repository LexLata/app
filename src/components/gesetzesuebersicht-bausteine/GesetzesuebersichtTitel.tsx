// Gemeinsamer Titelbereich der Gesetzesübersicht mit Desktop-Auswahlfarben und mobilem Umbruch.
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { pxSkaliert } from '@/lib/stil/paddingRollen';
import type { CSSProperties } from 'react';

export function GesetzesuebersichtTitel({
  kurztitel,
  langtitel,
  ausgewaehlt = false,
}: {
  kurztitel: string;
  langtitel: string;
  ausgewaehlt?: boolean;
}) {
  const plattformart = useStilPlattformart();
  const uiFaktor = useUiSkalierungsFaktor();
  const textRollen = useTextRollen();
  const umbruch: CSSProperties =
    plattformart === 'mobile'
      ? { overflowWrap: 'anywhere' }
      : { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };

  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div
        style={{
          ...textRollen.standardtextBetont,
          color: ausgewaehlt ? 'var(--auswahl-text)' : 'var(--text-primaer)',
          ...umbruch,
        }}
      >
        <TextAnzeige text={kurztitel} />
      </div>
      {!!langtitel && (
        <div
          style={{
            ...(plattformart === 'mobile'
              ? textRollen.hinweistext
              : { fontSize: pxSkaliert(12, uiFaktor) }),
            color: ausgewaehlt ? 'var(--auswahl-text-sekundaer)' : 'var(--text-sekundaer)',
            ...umbruch,
          }}
        >
          <TextAnzeige text={langtitel} />
        </div>
      )}
    </div>
  );
}
