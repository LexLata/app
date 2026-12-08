// Gesetzesuebersicht.zeile.tsx
// Zeile der Gesetzesübersicht: Bezeichnung, Auswahlzustand und Kurzbefehl-Chip.
import { GesetzesuebersichtTitel } from '@/components/gesetzesuebersicht-bausteine/gesetzesuebersicht-bausteine.index';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzeskurzbefehl } from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { zeilePadding } from '@/lib/stil/paddingRollen';
import { KurzbefehlChip } from './Gesetzesuebersicht.kurzbefehlChip';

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
  onAufnahmeStart: (schluessel: string) => void;
  onAufnahmeStop: (schluessel: string) => void;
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
  onAufnahmeStart,
  onAufnahmeStop,
  onGesetzeskurzbefehleGeaendert,
}: GesetzeszeileProps) {
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  const schluessel = gesetzesreferenzSchluessel(gesetz);
  return (
    <div
      onClick={() => onSelektieren()}
      onDoubleClick={() => onOeffnen()}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: abstandRollen.gross,
        padding: zeilePadding(uiFaktor),
        borderBottom: '1px solid var(--rahmen)',
        cursor: 'pointer',
        background: aktiv ? 'var(--auswahl-bg)' : mausDarueber ? 'var(--hover)' : 'transparent',
        transition: 'background 0.1s',
      }}
    >
      <GesetzesuebersichtTitel kurztitel={titel} langtitel={gesetz.langtitel} ausgewaehlt={aktiv} />

      {/* Kurzbefehl-Chip – verwaltet seinen Recording-Zustand selbst */}
      <KurzbefehlChip
        schluessel={schluessel}
        gesetz={gesetz}
        kurzbefehl={kurzbefehl}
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
