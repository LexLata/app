// MobilerStartbildschirm.tsx
// Zeigt den App-Start bis zur Bestandsbereitschaft und Startnavigation an.
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { pxSkaliert } from '@/lib/stil/paddingRollen';
import '@/assets/startbildschirm.css';

export function MobilerStartbildschirm() {
  const faktor = useUiSkalierungsFaktor();
  const abstand = useAbstandRollen();
  const text = useTextRollen();
  const logogroesse = pxSkaliert(150, faktor);

  return (
    <div className="mobiler-startbildschirm">
      <div
        className="lexlata-logo"
        aria-hidden
        style={{ width: logogroesse, flexBasis: logogroesse, marginBottom: abstand.gross }}
      />
      <div
        className="mobiler-startbildschirm-name"
        style={{ ...text.startbildschirmName, marginBottom: abstand.sehrKompakt }}
      >
        <TextAnzeige text="LexLata" />
      </div>
      <div className="mobiler-startbildschirm-status" role="status" style={text.hinweistext}>
        <TextAnzeige text="Lädt …" />
      </div>
    </div>
  );
}
