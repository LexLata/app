// Desktop-Rahmen und Tastenkürzel für die gemeinsame Exportauswahl.
import {
  OverlayRahmen,
  OVERLAY_BREITE_KOMPAKT,
  OverlayKopfzeile,
} from '@/components/overlay-rahmen/overlay-rahmen.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { useEffect, useRef } from 'react';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { exportiere, type ExportKategorie } from '@/lib/import-export/import-export.index';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { overlayAussenPadding } from '@/lib/stil/paddingRollen';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { Export } from '@phosphor-icons/react';
import { usePlattform } from '@/hooks/utils/usePlattform';
import {
  findeTastenkuerzel,
  tastenkuerzelAnzeige,
} from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
import {
  ExportauswahlInhalt,
  useExportauswahl,
} from '@/components/dateiaustausch-bedienung/dateiaustausch-bedienung.index';

interface ExportOverlayProps {
  aktuellesGesetz: Gesetzesreferenz | null;
  onSchliessen: () => void;
}

function tastenkuerzelPosition(kategorie: ExportKategorie) {
  return kategorie === 'gesetzeskurzbefehle' ? 8 : 0;
}

export function ExportOverlay({ aktuellesGesetz, onSchliessen }: ExportOverlayProps) {
  const { istMac, plattform } = usePlattform();
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  const textRollen = useTextRollen();
  const rahmenRef = useRef<HTMLDivElement>(null);
  const steuerung = useExportauswahl(
    aktuellesGesetz,
    (kategorien) => exportiere(kategorien, { aktuellesGesetz: aktuellesGesetz ?? undefined }),
    () => {
      if (rahmenRef.current) onSchliessen();
    },
  );

  useEffect(() => {
    const t = setTimeout(() => rahmenRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, []);

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') {
      const treffer = findeTastenkuerzel(e, ['export-sammlung', 'export-starten'], plattform);
      // Auch mit Fokus auf der Exportschaltfläche zählt nur ein katalogisiertes Enter.
      e.preventDefault();
      if (treffer?.id === 'export-sammlung') {
        void steuerung.starteExport(new Set(['vollstaendigeSammlung']));
      } else if (treffer?.id === 'export-starten') {
        void steuerung.starteExport();
      }
    } else if (!steuerung.laeuft && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const taste = e.key.toLowerCase();
      const eintrag = steuerung.eintraege.find(
        ({ kategorie, label }) =>
          label.charAt(tastenkuerzelPosition(kategorie)).toLowerCase() === taste,
      );
      if (eintrag) {
        e.preventDefault();
        steuerung.wechsleKategorie(eintrag.kategorie);
      }
    }
  }

  return (
    <OverlayRahmen
      onSchliessen={onSchliessen}
      breite={OVERLAY_BREITE_KOMPAKT}
      kannSchliessen={!steuerung.laeuft}
    >
      <div
        ref={rahmenRef}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, outline: 'none' }}
      >
        <OverlayKopfzeile icon={Export} titel="Export" />
        <div
          style={{
            padding: overlayAussenPadding(uiFaktor),
            display: 'flex',
            flexDirection: 'column',
            gap: abstandRollen.gross,
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
          }}
        >
          <span style={textRollen.hinweistext}>
            <TextAnzeige text="Wählen Sie aus, was Sie exportieren möchten:" />
          </span>
          <ExportauswahlInhalt
            steuerung={steuerung}
            tastenkuerzel={{
              position: tastenkuerzelPosition,
              sammlungAnzeige: tastenkuerzelAnzeige('export-sammlung', istMac),
            }}
          />
        </div>
      </div>
    </OverlayRahmen>
  );
}
