// Vollbildmenü mit gruppierten Zielen und ihren verfügbaren Aktionen.
import {
  ArrowsClockwise,
  ArrowsLeftRight,
  ArrowUUpLeft,
  ArrowUUpRight,
  Books,
  CaretRight,
  Gear,
  Info,
  Keyboard,
  MagnifyingGlass,
  ShieldCheck,
  Warning,
  type Icon,
} from '@phosphor-icons/react';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import { Listenzeile } from '@/components/bedienbausteine/listenzeile/listenzeile.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useRadiusRollen } from '@/hooks/stil/useRadiusRollen';
import { useIconGroessen, useTextRollen } from '@/hooks/stil/useTextRollen';
import { zeilePadding } from '@/lib/stil/paddingRollen';
import type { Markierungsverfuegbarkeit } from '@/hooks/markierungen/aktionskern/aktionskern.index';
import { useOverlayEbene } from '@/mobile/overlay/stapel/overlayEbene';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';

interface Menueeintrag {
  titel: string;
  Icon: Icon;
  aktion: () => void;
  anzahl?: number;
  fokuskennung?: string;
}

export function MobileMenueOverlay({
  markierungsverfuegbarkeit,
  onMarkierungshistorie,
  markierungskonflikte,
  onAktualisierenOeffnen,
  onGesetzesuebersichtOeffnen,
  onVolltextsucheOeffnen,
  onEinstellungenOeffnen,
  onDateiaustauschOeffnen,
  onTastenkuerzelOeffnen,
  onDatenschutzOeffnen,
  onUeberOeffnen,
}: {
  markierungsverfuegbarkeit: Markierungsverfuegbarkeit;
  onMarkierungshistorie: (richtung: 'rueckgaengig' | 'wiederholen') => void;
  markierungskonflikte: { anzahl: number; oeffne: () => void };
  onAktualisierenOeffnen: () => void;
  onGesetzesuebersichtOeffnen: () => void;
  onVolltextsucheOeffnen: () => void;
  onEinstellungenOeffnen: () => void;
  onDateiaustauschOeffnen: () => void;
  onTastenkuerzelOeffnen: () => void;
  onDatenschutzOeffnen: () => void;
  onUeberOeffnen: () => void;
}) {
  const { aktiv } = useOverlayEbene();
  const abstandRollen = useAbstandRollen();
  const textRollen = useTextRollen();
  const iconGroessen = useIconGroessen();
  const buttonRollen = useButtonRollen();
  const radiusRollen = useRadiusRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const historienaktionen = [
    {
      richtung: 'rueckgaengig',
      name: 'Markierung rückgängig machen',
      Icon: ArrowUUpLeft,
      verfuegbar: markierungsverfuegbarkeit.kannRueckgaengig,
    },
    {
      richtung: 'wiederholen',
      name: 'Markierung wiederholen',
      Icon: ArrowUUpRight,
      verfuegbar: markierungsverfuegbarkeit.kannWiederholen,
    },
  ] as const;
  const gruppen: Menueeintrag[][] = [
    [
      { titel: 'Gesetzesübersicht', Icon: Books, aktion: onGesetzesuebersichtOeffnen },
      { titel: 'Volltextsuche', Icon: MagnifyingGlass, aktion: onVolltextsucheOeffnen },
    ],
    [
      { titel: 'Gesetze aktualisieren', Icon: ArrowsClockwise, aktion: onAktualisierenOeffnen },
      { titel: 'Import / Export', Icon: ArrowsLeftRight, aktion: onDateiaustauschOeffnen },
      {
        titel: 'Markierungskonflikte',
        Icon: Warning,
        aktion: markierungskonflikte.oeffne,
        fokuskennung: 'markierungskonflikte',
        anzahl: markierungskonflikte.anzahl,
      },
    ],
    [
      { titel: 'Einstellungen', Icon: Gear, aktion: onEinstellungenOeffnen },
      { titel: 'Tastenkürzel', Icon: Keyboard, aktion: onTastenkuerzelOeffnen },
      { titel: 'Datenschutz', Icon: ShieldCheck, aktion: onDatenschutzOeffnen },
      { titel: 'Über LexLata', Icon: Info, aktion: onUeberOeffnen },
    ],
  ];

  return (
    <MobileOverlayRahmen titel="Menü">
      <div className="mobile-menue" style={{ gap: abstandRollen.standard }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: abstandRollen.gross,
            padding: zeilePadding(uiFaktor, plattformart),
          }}
        >
          <TextAnzeige
            element="span"
            text="Markierungen"
            style={{ ...textRollen.standardtext, flex: 1, overflowWrap: 'anywhere' }}
          />
          <div
            style={{
              display: 'flex',
              flexShrink: 0,
              background: 'var(--bg-leiste)',
              borderRadius: radiusRollen.bedieninsel,
            }}
          >
            {historienaktionen.map(({ richtung, name, Icon, verfuegbar }) => {
              const deaktiviert = !aktiv || !verfuegbar;
              return (
                <Bedienknopf
                  key={richtung}
                  beschriftung={name}
                  disabled={deaktiviert}
                  stil={buttonRollen.iconButton(deaktiviert)}
                  onClick={() => onMarkierungshistorie(richtung)}
                >
                  <Icon aria-hidden size={iconGroessen.iconButton} />
                </Bedienknopf>
              );
            })}
          </div>
        </div>
        {gruppen.map((gruppe) => (
          <div role="group" key={gruppe[0]?.titel}>
            {gruppe.map(({ titel, Icon, aktion, anzahl, fokuskennung }) => (
              <Listenzeile
                key={titel}
                data-fokusursprung={fokuskennung}
                markiert={false}
                fokussierbar
                onClick={(event) => {
                  if (!aktiv) return;
                  event.currentTarget.focus({ preventScroll: true });
                  aktion();
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  if (!event.repeat) event.currentTarget.click();
                }}
              >
                <Icon aria-hidden size={iconGroessen.standard} className="mobile-menue-icon" />
                <TextAnzeige
                  element="span"
                  text={titel}
                  style={{ ...textRollen.standardtext, flex: 1, overflowWrap: 'anywhere' }}
                />
                <>
                  {!!anzahl && (
                    <TextAnzeige
                      element="span"
                      text={String(anzahl)}
                      style={textRollen.standardtext}
                    />
                  )}
                </>
                <CaretRight aria-hidden size={iconGroessen.klein} className="mobile-menue-icon" />
              </Listenzeile>
            ))}
          </div>
        ))}
      </div>
    </MobileOverlayRahmen>
  );
}
