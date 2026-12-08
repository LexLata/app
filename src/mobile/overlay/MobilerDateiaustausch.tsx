// Mobiles Vollbildoverlay für Import und Export, mit gemeinsamer Exportauswahl.
import { useEffect, useRef } from 'react';
import {
  ExportauswahlInhalt,
  useExportauswahl,
} from '@/components/dateiaustausch-bedienung/dateiaustausch-bedienung.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { ScrollFades } from '@/components/bedienbausteine/ScrollFades';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useScrollFades } from '@/hooks/utils/useScrollFades';
import { overlayAussenPadding } from '@/lib/stil/paddingRollen';
import { exportiereMobil } from '@/lib/import-export/import-export.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { MobileOverlayRahmen } from './MobileOverlayRahmen';
import { useOverlayEbene } from './stapel/overlayEbene';
import { useMobilerExportSchliessschutz } from './useMobilerExportSchliessschutz';

export function MobilerDateiaustausch({
  aktuellesGesetz,
  exportFokussieren,
  onImportAnfragen,
}: {
  aktuellesGesetz?: Gesetzesreferenz;
  exportFokussieren: boolean;
  onImportAnfragen: () => Promise<void>;
}) {
  const { aktiv } = useOverlayEbene();
  const exportAbschnitt = useRef<HTMLElement>(null);
  const fokusOffen = useRef(exportFokussieren);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fades = useScrollFades(scrollRef, 'vertikal');
  const abstandRollen = useAbstandRollen();
  const buttonRollen = useButtonRollen();
  const textRollen = useTextRollen();
  const aussenPadding = overlayAussenPadding(useUiSkalierungsFaktor(), 'mobile');
  const { exportLaeuft, mitSchliessschutz, schliesseUrsprung } = useMobilerExportSchliessschutz();
  const steuerung = useExportauswahl(
    aktuellesGesetz ?? null,
    (kategorien) => mitSchliessschutz(() => exportiereMobil(kategorien, { aktuellesGesetz })),
    schliesseUrsprung,
    'mobile',
  );

  useEffect(() => {
    const abschnitt = exportAbschnitt.current;
    if (!aktiv || !fokusOffen.current || !abschnitt) return;
    fokusOffen.current = false;
    abschnitt.focus();
    abschnitt.scrollIntoView?.({ block: 'start' });
  }, [aktiv]);

  const abschnittStil = { display: 'grid', gap: abstandRollen.standard };
  const ueberschriftStil = { ...textRollen.overlayUeberschrift, margin: 0 };
  return (
    <MobileOverlayRahmen titel="Import / Export" inhaltScrollt={false} gesperrt={exportLaeuft}>
      <div className="mobile-suchtreffer">
        <div ref={scrollRef} className="mobile-suchtreffer-scroll">
          <div
            className="mobile-informationsinhalt"
            style={{
              ...abschnittStil,
              gap: abstandRollen.gross,
              padding: aussenPadding,
              paddingBottom: `calc(${aussenPadding}px + env(safe-area-inset-bottom, 0px))`,
            }}
          >
            <section style={abschnittStil}>
              <TextAnzeige element="h2" text="Import" style={ueberschriftStil} />
              <button
                type="button"
                disabled={exportLaeuft}
                onClick={() => void onImportAnfragen()}
                style={buttonRollen.sekundaer(exportLaeuft)}
              >
                <TextAnzeige text="Dateien auswählen" />
              </button>
            </section>
            <section ref={exportAbschnitt} tabIndex={-1} style={abschnittStil}>
              <TextAnzeige element="h2" text="Export" style={ueberschriftStil} />
              <ExportauswahlInhalt steuerung={steuerung} />
            </section>
          </div>
        </div>
        <ScrollFades achse="vertikal" vorAnfang={fades.vorAnfang} nachEnde={fades.nachEnde} />
      </div>
    </MobileOverlayRahmen>
  );
}
