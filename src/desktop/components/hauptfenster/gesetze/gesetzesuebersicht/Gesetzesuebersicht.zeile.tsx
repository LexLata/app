// Gesetzesuebersicht.zeile.tsx
// Zeile der Gesetzesübersicht: Bezeichnung, Auswahlzustand und Kurzbefehl-Chip.
import { GesetzesuebersichtTitel } from '@/components/gesetzesuebersicht-bausteine/gesetzesuebersicht-bausteine.index';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { Gesetzeskurzbefehl } from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { zeilePadding } from '@/lib/stil/paddingRollen';
import { KurzbefehlChip, type KurzbefehlAufnahme } from './Gesetzesuebersicht.kurzbefehlChip';

interface GesetzeszeileProps {
  gesetz: LesbarerSuchverzeichniseintrag;
  /** Kurztitel, bei gleichem Kurztitel eines anderen Gesetzes mit Normgeber. */
  titel: string;
  aktiv: boolean;
  mausDarueber: boolean;
  andereAufnahmeAktiv: boolean;
  kurzbefehl: Gesetzeskurzbefehl | null;
  onSelektieren: () => void;
  onOeffnen: () => void;
  onHover: (aktiv: boolean) => void;
  aufnahme: KurzbefehlAufnahme | null;
  onAufnahmeStart: () => void;
  onAufnahmeStop: () => void;
  onGesetzeskurzbefehleGeaendert: () => void;
}

export function Gesetzeszeile({
  gesetz,
  titel,
  aktiv,
  mausDarueber,
  andereAufnahmeAktiv,
  kurzbefehl,
  onSelektieren,
  onOeffnen,
  onHover,
  aufnahme,
  onAufnahmeStart,
  onAufnahmeStop,
  onGesetzeskurzbefehleGeaendert,
}: GesetzeszeileProps) {
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  const titelbereich = (
    <GesetzesuebersichtTitel kurztitel={titel} langtitel={gesetz.langtitel} ausgewaehlt={aktiv} />
  );
  return (
    <div
      onClick={() => onSelektieren()}
      onDoubleClick={() => onOeffnen()}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      style={{
        display: 'flex',
        flexWrap: aufnahme === null ? undefined : 'wrap',
        alignItems: 'center',
        gap: abstandRollen.gross,
        padding: zeilePadding(uiFaktor),
        borderBottom: '1px solid var(--rahmen)',
        cursor: 'pointer',
        background: aktiv ? 'var(--auswahl-bg)' : mausDarueber ? 'var(--hover)' : 'transparent',
        transition: 'background 0.1s',
      }}
    >
      {aufnahme === null ? (
        titelbereich
      ) : (
        <div style={{ flex: '1 1 max-content', minWidth: 0 }}>{titelbereich}</div>
      )}

      <KurzbefehlChip
        aufnahme={aufnahme}
        gesetz={gesetz}
        kurzbefehl={kurzbefehl}
        aktiv={aktiv}
        rowHovered={mausDarueber}
        anyRecording={andereAufnahmeAktiv}
        onGesetzeskurzbefehleGeaendert={onGesetzeskurzbefehleGeaendert}
        onSelektieren={() => onSelektieren()}
        onRecordingStart={onAufnahmeStart}
        onRecordingStop={onAufnahmeStop}
      />
    </div>
  );
}
