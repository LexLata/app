// Willkommensansicht.tsx
// Zeigt den Einstieg, wenn noch kein Gesetz geöffnet ist oder das Gesetz des
// aktiven Tabs nicht geladen werden kann (dann mit Hinweis statt „LexLata“).
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { usePlattform } from '@/hooks/utils/usePlattform';
import { tastenkuerzelAnzeige } from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
import { OeffnenIcon } from '@/components/bedienbausteine/Schnellaktionssymbole';
import { useIconGroessen } from '@/hooks/stil/useTextRollen';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { pxSkaliert, badgePadding } from '@/lib/stil/paddingRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useRadiusRollen } from '@/hooks/stil/useRadiusRollen';
import '@/assets/startbildschirm.css';

export function Willkommensansicht({
  onOeffnenOverlayOeffnen,
  wirdGeladen = false,
  titel = 'LexLata',
}: { titel?: string } & (
  | { onOeffnenOverlayOeffnen?: () => void; wirdGeladen?: false }
  | { wirdGeladen: true; onOeffnenOverlayOeffnen?: never }
)) {
  const iconGroessen = useIconGroessen();
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  const radiusRollen = useRadiusRollen();
  const { istMac } = usePlattform();
  return (
    <div
      role={wirdGeladen || titel !== 'LexLata' ? 'status' : undefined}
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: abstandRollen.gross,
        color: 'var(--text-sekundaer)',
      }}
    >
      <div
        className="lexlata-logo"
        aria-hidden
        style={{
          width: pxSkaliert(150, uiFaktor),
          height: pxSkaliert(150, uiFaktor),
        }}
      />
      <TextAnzeige
        element="div"
        style={{ fontSize: pxSkaliert(16, uiFaktor), fontWeight: 500 }}
        text={titel}
      />
      {wirdGeladen || onOeffnenOverlayOeffnen ? (
        <div
          style={{
            fontSize: pxSkaliert(13, uiFaktor),
            lineHeight: textRollen.standardtext.lineHeight,
            display: 'flex',
            alignItems: 'center',
            gap: abstandRollen.kompakt,
          }}
        >
          {wirdGeladen ? (
            <TextAnzeige text="Gesetz wird geladen" />
          ) : (
            <>
              <button
                onClick={onOeffnenOverlayOeffnen}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: abstandRollen.kompakt,
                  background: 'none',
                  border: 'none',
                  color: 'var(--akzent)',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  fontSize: 'inherit',
                  lineHeight: 'inherit',
                  padding: 0,
                  textDecoration: 'underline',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center' }}>
                  <OeffnenIcon groesse={iconGroessen.standard} />
                </span>
                <TextAnzeige text="Gesetz oder Norm öffnen" />
              </button>
              <kbd
                style={{
                  ...textRollen.mikrotext,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: 'inherit',
                  padding: badgePadding(uiFaktor),
                  borderRadius: radiusRollen.klein,
                  border: '1px solid var(--rahmen)',
                  background: 'var(--bg-leiste)',
                }}
              >
                <TextAnzeige text={tastenkuerzelAnzeige('oeffnen', istMac)} />
              </kbd>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
