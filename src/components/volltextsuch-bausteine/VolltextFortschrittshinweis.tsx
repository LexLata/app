// Fortschritt der Gesamtsuche als Statusmeldung für Bildschirmleser.
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { zeilePadding } from '@/lib/stil/paddingRollen';

export function VolltextFortschrittshinweis({ text }: { text: string }) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  return (
    <div
      role="status"
      style={{ ...textRollen.hinweistext, padding: zeilePadding(uiFaktor, plattformart) }}
    >
      <TextAnzeige text={text} />
    </div>
  );
}
