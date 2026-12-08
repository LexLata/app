// Modales Teiloverlay mit den Aktionen für genau eine Gesetzesreferenz.
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { zeilePadding } from '@/lib/stil/paddingRollen';
import { useState } from 'react';
import { useGesetzLoeschung } from '@/hooks/useGesetzLoeschung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { exportiereMobil } from '@/lib/import-export/import-export.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useMobilerExportSchliessschutz } from './useMobilerExportSchliessschutz';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';

export function Gesetzesuebersichtsaktionen({
  gesetz,
  onLoeschen,
}: {
  gesetz: Gesetzesreferenz;
  onLoeschen: () => Promise<void>;
}) {
  const { loescht, loesche, laeuft } = useGesetzLoeschung(onLoeschen);
  const [exportfehler, setExportfehler] = useState<string | null>(null);
  const { exportLaeuft, mitSchliessschutz, schliesseUrsprung } = useMobilerExportSchliessschutz();

  async function exportieren() {
    if (laeuft()) return;
    setExportfehler(null);
    try {
      const ergebnis = await mitSchliessschutz(() =>
        exportiereMobil(new Set(['aktuellesGesetz']), { aktuellesGesetz: gesetz }),
      );
      if (ergebnis === 'gespeichert' || ergebnis === 'uebergeben') schliesseUrsprung();
      if (ergebnis === 'keineDaten') setExportfehler('Für dieses Gesetz liegen keine Daten vor.');
    } catch (fehler) {
      console.error('Export fehlgeschlagen:', fehler);
      setExportfehler('Die Datei konnte nicht exportiert werden.');
    }
  }

  async function loeschen() {
    if (exportLaeuft) return;
    await loesche(gesetz);
  }
  const textRollen = useTextRollen();
  const buttonRollen = useButtonRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();

  const aktionenGesperrt = loescht || exportLaeuft;
  return (
    <MobileOverlayRahmen titel={gesetz.kurztitel} gesperrt={exportLaeuft}>
      <div style={{ display: 'grid', padding: zeilePadding(uiFaktor, plattformart) }}>
        <Bedienknopf
          beschriftung={`${gesetz.kurztitel} exportieren`}
          onClick={() => void exportieren()}
          disabled={aktionenGesperrt}
          stil={buttonRollen.textbutton(aktionenGesperrt)}
        >
          <TextAnzeige text={exportLaeuft ? 'Exportiert …' : 'Exportieren'} />
        </Bedienknopf>
        {!!exportfehler && <TextAnzeige text={exportfehler} style={textRollen.fehlertext} />}
        <Bedienknopf
          beschriftung={`${gesetz.kurztitel} löschen`}
          onClick={() => void loeschen()}
          disabled={aktionenGesperrt}
          stil={buttonRollen.destruktiv(true)}
        >
          <TextAnzeige text="Löschen" />
        </Bedienknopf>
      </div>
    </MobileOverlayRahmen>
  );
}
