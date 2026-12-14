// ErweitertAbschnitt.tsx
// Kategorie „Erweitert“: „Beim Import taggen“, EU-Recht (Fassung bei Import und
// Aktualisierung, Durchführungsrechtsakte in „Gesetz oder Norm öffnen“) und
// zuletzt „Alle Einstellungen zurücksetzen“. Plattformbezogene Teile wählt die
// Hülle über `plattform.art`:
// - Desktop: Minimalistischer Modus (vorn), Plattformfremde UI und
//   Fenstertitelleiste (vor dem Zurücksetzen), siehe ErweitertDesktopOptionen.tsx.
// - Mobile: Tastatur (vor dem Zurücksetzen), siehe TastaturOption.tsx.
// Bestätigung und Ausführung des Zurücksetzens liegen in der jeweiligen Hülle
// (Desktop sofort, Mobile beim Schließen); hier nur Darstellung.

import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import type { NachbereitungBeiImport } from '@/lib/einstellungen/einstellungen.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { OVERLAY_KOPF_VERTIKAL_ROH, pxSkaliert } from '@/lib/stil/paddingRollen';
import {
  EinstellungenZeile,
  EinstellungenCheckboxZeile,
  EinstellungenSelect,
} from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';
import {
  FensterOptionen,
  MinimalistischerModusOption,
  type DesktopErweitertOptionen,
} from './ErweitertDesktopOptionen';
import { TastaturOption, type MobileErweitertOptionen } from './TastaturOption';

const ZURUECKSETZEN_HINWEIS = 'Setzt alle Einstellungen auf ihre Standardwerte zurück.';

interface ErweitertAbschnittProps {
  euFassung: EuFassung;
  onEuFassungAendern: (wert: EuFassung) => void;
  euDurchfuehrungsaktSuche: boolean;
  onEuDurchfuehrungsaktSucheAendern: (wert: boolean) => void;
  nachbereitungBeiImport: NachbereitungBeiImport;
  onNachbereitungBeiImportAendern: (wert: NachbereitungBeiImport) => void;
  plattform: DesktopErweitertOptionen | MobileErweitertOptionen;
  zuruecksetzenLaeuft: boolean;
  onZuruecksetzen: () => void;
}

export function ErweitertAbschnitt({
  euFassung,
  onEuFassungAendern,
  euDurchfuehrungsaktSuche,
  onEuDurchfuehrungsaktSucheAendern,
  nachbereitungBeiImport,
  onNachbereitungBeiImportAendern,
  plattform,
  zuruecksetzenLaeuft,
  onZuruecksetzen,
}: ErweitertAbschnittProps) {
  const textRollen = useTextRollen();
  const buttonRollen = useButtonRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();

  return (
    <>
      {plattform.art === 'desktop' ? <MinimalistischerModusOption optionen={plattform} /> : null}
      <EinstellungenZeile
        marginTop={plattform.art === 'desktop' ? undefined : 0}
        label={
          <TextAnzeige
            element="label"
            htmlFor="import-taggen-select"
            style={textRollen.standardtext}
            text="Beim Import taggen"
          />
        }
      >
        <EinstellungenSelect
          id="import-taggen-select"
          value={nachbereitungBeiImport}
          onChange={(e) =>
            onNachbereitungBeiImportAendern(e.target.value as NachbereitungBeiImport)
          }
        >
          <TextAnzeige element="option" value="aus" text="Aus" />
          <TextAnzeige element="option" value="verweise" text="Nur Verweise" />
          <TextAnzeige element="option" value="saetze" text="Nur Sätze" />
          <TextAnzeige element="option" value="saetze-und-verweise" text="Sätze und Verweise" />
        </EinstellungenSelect>
      </EinstellungenZeile>
      <TextAnzeige
        element="div"
        style={{ ...textRollen.hinweistext, marginTop: 0, marginBottom: pxSkaliert(12, uiFaktor) }}
        text={
          'Nur relevant, wenn selbst erstellte GesetzesXML-Dateien importiert werden. „Nur Sätze“ erhält vorhandene Verweise; „Nur Verweise“ erhält die vorhandene Satzstruktur.'
        }
      />

      <TextAnzeige
        element="div"
        style={{
          ...textRollen.abschnittsUeberschrift,
          paddingBottom: abstandRollen.sehrKompakt,
          marginTop: abstandRollen.abschnitt,
        }}
        text="EU-Recht"
      />
      <TextAnzeige
        element="label"
        htmlFor="eu-fassung-select"
        style={{ ...textRollen.standardtext, display: 'block' }}
        text="Fassung bei Import und Aktualisierung"
      />
      <EinstellungenSelect
        id="eu-fassung-select"
        value={euFassung}
        onChange={(e) => onEuFassungAendern(e.target.value as EuFassung)}
        style={{ width: '100%', marginTop: abstandRollen.sehrKompakt }}
      >
        <TextAnzeige
          element="option"
          value="konsolidiert-mit-erwaegungsgruenden"
          text="Konsolidiert mit Erwägungsgründen"
        />
        <TextAnzeige element="option" value="konsolidiert" text="Konsolidiert" />
        <TextAnzeige element="option" value="original" text="Originaltext" />
      </EinstellungenSelect>
      <TextAnzeige
        element="div"
        style={{ ...textRollen.hinweistext, marginTop: pxSkaliert(6, uiFaktor) }}
        text={
          euFassung === 'konsolidiert-mit-erwaegungsgruenden'
            ? 'Aktuellste verfügbare konsolidierte Fassung. Fehlende Erwägungsgründe werden aus dem Originaltext ergänzt.'
            : euFassung === 'konsolidiert'
              ? 'Aktuellste verfügbare konsolidierte Fassung ohne Ergänzungen aus dem Originaltext.'
              : 'Originaltext ohne spätere Änderungen.'
        }
      />
      <TextAnzeige
        element="div"
        style={{ ...textRollen.hinweistext, marginTop: pxSkaliert(6, uiFaktor) }}
        text="Ist die gewählte Fassung nicht verfügbar, wird nach Möglichkeit die andere Fassung verwendet."
      />
      <EinstellungenCheckboxZeile
        checked={euDurchfuehrungsaktSuche}
        onChange={onEuDurchfuehrungsaktSucheAendern}
        text="Durchführungsrechtsakte in „Gesetz oder Norm öffnen“ anzeigen"
      />

      {plattform.art === 'desktop' ? (
        <FensterOptionen optionen={plattform} />
      ) : (
        <TastaturOption optionen={plattform} />
      )}

      {/* --- Zurücksetzen --- (letzter Punkt in Erweitert) */}
      <div
        style={{
          borderTop: '1px solid var(--rahmen)',
          paddingTop: pxSkaliert(OVERLAY_KOPF_VERTIKAL_ROH, uiFaktor),
          marginTop: pxSkaliert(14, uiFaktor),
        }}
      >
        <TextAnzeige
          element="button"
          onClick={onZuruecksetzen}
          disabled={zuruecksetzenLaeuft}
          style={buttonRollen.sekundaer(zuruecksetzenLaeuft)}
          text={zuruecksetzenLaeuft ? 'Wird zurückgesetzt …' : 'Alle Einstellungen zurücksetzen'}
        />
        <TextAnzeige
          element="div"
          style={{ ...textRollen.hinweistext, marginTop: pxSkaliert(6, uiFaktor) }}
          text={ZURUECKSETZEN_HINWEIS}
        />
      </div>
    </>
  );
}
