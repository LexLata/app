// Anzeige der Sammelverknüpfung und ihrer aufklappbaren Erklärung.
import { Link, Question } from '@phosphor-icons/react';
import {
  useId,
  type CSSProperties,
  type Dispatch,
  type ReactElement,
  type SetStateAction,
} from 'react';
import { TextAnzeige, TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useIconGroessen, useTextRollen } from '@/hooks/stil/useTextRollen';
import { erzeugeRadiusRollen } from '@/lib/stil/radiusRollen';
import {
  ALLGEMEINE_VERKNUEPFUNG_HILFE,
  KonfliktseitenleisteHilfe,
} from './KonfliktseitenleisteHilfe';

interface Rueckmeldung {
  meldung: string | null;
  fehler: string | null;
}

export function VerknuepfungsRueckmeldung({
  meldung,
  fehler,
  hilfe,
}: Rueckmeldung & { hilfe?: ReactElement | null }) {
  const textRollen = useTextRollen();
  const abstandRollen = useAbstandRollen();
  return (
    <>
      {!!meldung && (
        <div
          style={{
            ...textRollen.standardtext,
            color: 'var(--text-sekundaer)',
            position: 'relative',
            marginBottom: fehler ? 0 : abstandRollen.gross,
          }}
        >
          <TextAnzeige text={meldung} />
          {!fehler && hilfe}
        </div>
      )}
      {!!fehler && (
        <div
          style={{
            ...textRollen.fehlertext,
            position: 'relative',
            marginBottom: abstandRollen.gross,
          }}
        >
          <TextAnzeige text={fehler} />
          {hilfe}
        </div>
      )}
    </>
  );
}

export function SammelverknuepfungInhalt({
  mobil,
  moeglich,
  moeglichkeitsFehler,
  buttonStil,
  gesperrt,
  verknuepfen,
  rueckmeldung,
  allgemeineRueckmeldung,
  aktionsFehler,
  hilfeOffen,
  setHilfeOffen,
  children,
}: {
  mobil: boolean;
  moeglich: boolean;
  moeglichkeitsFehler: string | null;
  buttonStil: CSSProperties;
  gesperrt: boolean;
  verknuepfen: () => void;
  rueckmeldung: Rueckmeldung;
  allgemeineRueckmeldung: boolean;
  aktionsFehler: string | null;
  hilfeOffen: boolean;
  setHilfeOffen: Dispatch<SetStateAction<boolean>>;
  children: ReactElement;
}) {
  const hilfeId = useId();
  const iconGroessen = useIconGroessen();
  const textRollen = useTextRollen();
  const buttonRollen = useButtonRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  const hatRueckmeldung = !!(rueckmeldung.meldung || rueckmeldung.fehler);
  const zeigeErklaerung = mobil && hilfeOffen;
  const erklaerung = () => (
    <TextAnzeige
      id={hilfeId}
      element="div"
      style={textRollen.hinweistext}
      text={ALLGEMEINE_VERKNUEPFUNG_HILFE}
    />
  );
  const mobileHilfe = () => (
    <TextAttributElement
      element="button"
      type="button"
      aria-label="Erklärung zur allgemeinen Verknüpfung"
      aria-expanded={hilfeOffen}
      aria-controls={hilfeOffen ? hilfeId : undefined}
      style={buttonRollen.iconButton()}
      onClick={() => setHilfeOffen((offen) => !offen)}
    >
      <Question size={iconGroessen.iconButton} aria-hidden="true" />
    </TextAttributElement>
  );
  const rueckmeldungsHilfe = mobil ? (
    allgemeineRueckmeldung && !moeglich ? (
      mobileHilfe()
    ) : null
  ) : (
    <KonfliktseitenleisteHilfe
      allgemeineRueckmeldung={allgemeineRueckmeldung}
      hilfeOffen={hilfeOffen}
      setHilfeOffen={setHilfeOffen}
      textRollen={textRollen}
      buttonRollen={buttonRollen}
      abstandRollen={abstandRollen}
      radiusRollen={erzeugeRadiusRollen(uiFaktor)}
      uiFaktor={uiFaktor}
    />
  );
  const zeigeRueckmeldungsErklaerung = zeigeErklaerung && !moeglich;
  return (
    <>
      {!!moeglich && (
        <div style={mobil ? { display: 'flex', alignItems: 'stretch' } : { display: 'contents' }}>
          <TextAttributElement
            element="button"
            style={buttonStil}
            disabled={gesperrt}
            title={
              mobil
                ? undefined
                : ALLGEMEINE_VERKNUEPFUNG_HILFE.replace(
                    'Diese Aktion aktualisiert nur',
                    'Aktualisiert',
                  )
            }
            onClick={verknuepfen}
          >
            <Link size={iconGroessen.standard} weight="regular" aria-hidden="true" />
            <TextAnzeige text="Mit aktuellen Normen verknüpfen" />
          </TextAttributElement>
          {mobil && (
            <div style={{ borderLeft: '1px solid var(--trenner-ebene)' }}>{mobileHilfe()}</div>
          )}
        </div>
      )}
      {zeigeErklaerung && moeglich ? erklaerung() : null}
      {!!moeglichkeitsFehler && (
        <TextAnzeige element="div" style={textRollen.fehlertext} text={moeglichkeitsFehler} />
      )}
      <VerknuepfungsRueckmeldung
        meldung={rueckmeldung.meldung}
        fehler={rueckmeldung.fehler}
        hilfe={rueckmeldungsHilfe}
      />
      {zeigeRueckmeldungsErklaerung && hatRueckmeldung ? erklaerung() : null}
      {children}
      {!!aktionsFehler && (
        <div style={{ ...textRollen.fehlertext, position: 'relative' }}>
          <TextAnzeige text={aktionsFehler} />
          {!hatRueckmeldung && rueckmeldungsHilfe}
          {zeigeRueckmeldungsErklaerung && !hatRueckmeldung ? erklaerung() : null}
        </div>
      )}
    </>
  );
}
