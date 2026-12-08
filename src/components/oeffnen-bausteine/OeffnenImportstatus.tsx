// OeffnenImportstatus.tsx
// Dauerhaft eingehängte Statusmeldung zum Import aus den Öffnen-Ansichten; sichtbar zeigt
// die Trefferzeile denselben Zustand, deshalb nur für Bildschirmleser wahrnehmbar.
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';

const NUR_BILDSCHIRMLESER = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
  border: 0,
} as const;

export function OeffnenImportstatus({ meldung }: { meldung: string }) {
  return (
    <div role="status" style={NUR_BILDSCHIRMLESER}>
      {meldung && <TextAnzeige text={meldung} />}
    </div>
  );
}
