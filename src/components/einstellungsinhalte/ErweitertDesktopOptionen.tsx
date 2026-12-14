// ErweitertDesktopOptionen.tsx
// Desktop-spezifische Teile der Kategorie „Erweitert“: Minimalistischer Modus
// (oberhalb der gemeinsamen Optionen), Plattformfremde UI anzeigen und die
// Linux-spezifische Fenstertitelleiste (unterhalb, vor dem Zurücksetzen). Die
// Fenstertitelleisten-Präferenz steht inhaltlich am nächsten an „Plattformfremde
// UI anzeigen“ und bleibt daher dort.

import { tastenkuerzelAnzeige } from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
import { usePlattform } from '@/hooks/utils/usePlattform';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { OVERLAY_KOPF_VERTIKAL_ROH, pxSkaliert } from '@/lib/stil/paddingRollen';
import {
  EinstellungenZeile,
  EinstellungenCheckboxZeile,
  EinstellungenSelect,
} from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';

/** Erweiterte Optionen des Desktop-Einstellungsfensters. */
export interface DesktopErweitertOptionen {
  art: 'desktop';
  minimalistischerModus: boolean;
  onMinimalistischerModusAendern: (wert: boolean) => void;
  /** Ob die App gerade unter Linux läuft – steuert, ob der
   *  Fenstertitelleisten-Abschnitt regulär (ohne plattformfremdeUiAnzeigen)
   *  sichtbar ist (siehe useLinuxTitelleistenPraeferenz.ts). */
  istLinux: boolean;
  linuxTitelleistenPraeferenz: 'nativ' | 'eigene' | null;
  onLinuxTitelleistenPraeferenzAendern: (wert: 'nativ' | 'eigene') => void;
  plattformfremdeUiAnzeigen: boolean;
  onPlattformfremdeUiAnzeigenAendern: (wert: boolean) => void;
}

export function MinimalistischerModusOption({
  optionen: { minimalistischerModus, onMinimalistischerModusAendern },
}: {
  optionen: DesktopErweitertOptionen;
}) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  return (
    <>
      {/* --- Minimalistischer Modus --- (vormals VerhaltenAbschnitt.tsx) */}
      <EinstellungenCheckboxZeile
        marginTop={0}
        checked={minimalistischerModus}
        onChange={onMinimalistischerModusAendern}
        text="Minimalistischer Modus"
      />
      <TextAnzeige
        element="div"
        style={{ ...textRollen.hinweistext, marginTop: 0, marginBottom: pxSkaliert(12, uiFaktor) }}
        text={
          'Blendet zusätzliche Bedienelemente aus, deren Funktionen auch per Kurzbefehl erreichbar sind (z.\u00a0B. die Verlaufspfeile in der Tableiste).'
        }
      />
    </>
  );
}

export function FensterOptionen({
  optionen: {
    istLinux,
    linuxTitelleistenPraeferenz,
    onLinuxTitelleistenPraeferenzAendern,
    plattformfremdeUiAnzeigen,
    onPlattformfremdeUiAnzeigenAendern,
  },
}: {
  optionen: DesktopErweitertOptionen;
}) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  const { istMac } = usePlattform();
  const zeigeTitelleistenAbschnitt: boolean = istLinux || plattformfremdeUiAnzeigen;
  return (
    <>
      <hr
        style={{
          border: 0,
          borderTop: '1px solid var(--rahmen)',
          marginTop: pxSkaliert(14, uiFaktor),
          marginBottom: pxSkaliert(OVERLAY_KOPF_VERTIKAL_ROH, uiFaktor),
        }}
      />

      {/* --- Plattformfremde UI anzeigen --- (vormals FensterAbschnitt.tsx) */}
      <EinstellungenCheckboxZeile
        checked={plattformfremdeUiAnzeigen}
        onChange={onPlattformfremdeUiAnzeigenAendern}
        text="Entwickler: Plattformfremde UI anzeigen"
      />
      <TextAnzeige
        element="div"
        style={{ ...textRollen.hinweistext, marginTop: 0, marginBottom: pxSkaliert(12, uiFaktor) }}
        text={'Betrifft die Fenstertitelleisten-Option und das Menü und den Menü-Button.'}
      />

      {/* --- Fenstertitelleiste --- (Linux-spezifisch, vormals
          FensterAbschnitt.tsx) */}
      {zeigeTitelleistenAbschnitt && (
        <>
          <EinstellungenZeile
            label={
              <TextAnzeige
                element="label"
                htmlFor="titelleiste-select"
                style={{ ...textRollen.standardtext }}
                text="Fenstertitelleiste"
              />
            }
          >
            <EinstellungenSelect
              id="titelleiste-select"
              value={linuxTitelleistenPraeferenz ?? 'nativ'}
              onChange={(e) =>
                onLinuxTitelleistenPraeferenzAendern(
                  e.target.value === 'eigene' ? 'eigene' : 'nativ',
                )
              }
            >
              <TextAnzeige element="option" value="nativ" text="Nativ" />
              <TextAnzeige element="option" value="eigene" text="Eigene (einheitlich)" />
            </EinstellungenSelect>
          </EinstellungenZeile>
          <TextAnzeige
            element="div"
            style={{
              ...textRollen.hinweistext,
              marginTop: 0,
              marginBottom: abstandRollen.sehrKompakt,
            }}
            text={`Gilt sofort für dieses Fenster. Andere bereits geöffnete Fenster übernehmen die Änderung erst nach ihrem eigenen Neustart (${tastenkuerzelAnzeige('schliessen-tab', istMac)} und erneutem Öffnen bzw. App-Neustart).${!istLinux ? ' Auf dieser Plattform wirkungslos – nur zur Vorschau.' : ''}`}
          />
        </>
      )}
    </>
  );
}
