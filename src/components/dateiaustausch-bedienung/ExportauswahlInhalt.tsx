// Gemeinsame Checkboxen und Exportaktion innerhalb des jeweiligen Overlay-Rahmens.
import { Checkbox } from '@/components/bedienbausteine/checkbox/checkbox.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { pxSkaliert } from '@/lib/stil/paddingRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import type { ExportKategorie } from '@/lib/import-export/import-export.index';
import type { useExportauswahl } from './useExportauswahl';

interface ExportauswahlInhaltProps {
  steuerung: ReturnType<typeof useExportauswahl>;
  tastenkuerzel?: {
    position: (kategorie: ExportKategorie) => number;
    sammlungAnzeige: string;
  };
}

export function ExportauswahlInhalt({ steuerung, tastenkuerzel }: ExportauswahlInhaltProps) {
  const buttonRollen = useButtonRollen();
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const mobil = useStilPlattformart() === 'mobile';
  const abstandRollen = useAbstandRollen();
  const { auswahl, laeuft, fehler, wechsleKategorie, starteExport } = steuerung;
  const eintraege: readonly { kategorie: ExportKategorie; label: string }[] = steuerung.eintraege;
  const exportGesperrt = auswahl.size === 0 || laeuft;

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: pxSkaliert(2, uiFaktor) }}>
        {eintraege.map(({ kategorie, label }) => {
          const position = tastenkuerzel?.position(kategorie);
          const text =
            tastenkuerzel && kategorie === 'vollstaendigeSammlung'
              ? `${label} ${tastenkuerzel.sammlungAnzeige}`
              : label;
          return (
            <label
              key={kategorie}
              style={{
                ...buttonRollen.sekundaerKompakt(laeuft),
                border: 'none',
                ...(mobil ? { whiteSpace: 'normal' } : {}),
                display: 'flex',
                alignItems: 'center',
                gap: abstandRollen.standard,
              }}
              onMouseEnter={(e) => {
                if (!laeuft) e.currentTarget.style.background = 'var(--hover)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent';
              }}
            >
              <Checkbox
                checked={auswahl.has(kategorie)}
                disabled={laeuft}
                onChange={() => wechsleKategorie(kategorie)}
              />
              <TextAnzeige
                text={text}
                hervorhebungen={
                  position === undefined ? undefined : [{ von: position, bis: position + 1 }]
                }
                hervorhebungStil={{ textDecoration: 'underline', fontWeight: 'inherit' }}
              />
            </label>
          );
        })}
      </div>

      {!!fehler && <TextAnzeige style={{ ...textRollen.fehlertext }} text={fehler} />}

      <div
        style={{ display: 'flex', justifyContent: 'flex-end', marginTop: pxSkaliert(8, uiFaktor) }}
      >
        <button
          type="button"
          onClick={() => void starteExport()}
          disabled={exportGesperrt}
          style={buttonRollen.primaer(exportGesperrt)}
        >
          <TextAnzeige text={laeuft ? 'Exportiert …' : 'Exportieren'} />
        </button>
      </div>
    </>
  );
}
