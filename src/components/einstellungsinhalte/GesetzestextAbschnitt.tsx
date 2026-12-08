// GesetzestextAbschnitt.tsx
// Einstellungen-Kategorie „Gesetzestext“: Schriftgröße, Schriftart, Zeilenabstand,
// neue Zeile für jeden Satz, Blocksatz, Silbentrennung, lesbare Zeilenlänge,
// Randbreite, Größe der Kontextleiste und Akzentfarbe für Gesetze.
//
// Gemeinsam für Desktop-Einstellungsfenster und mobile Einstellungen; die Hüllen
// binden die Werte an ihren Anwendungsvertrag (Desktop sofort, Mobile Bearbeitung).
// Plattformbezogen ist nur der Schriftgrößenbereich (SCHRIFTGROESSE_WERTE) und auf
// Mobile die Touch-Höhe des Reglers; die Randstufen übersetzt gesetzestextDarstellung.
// Die Schriftgröße wird als Zahl ohne Einheit angezeigt (intern CSS-px).
//
// Zeilen nutzen EinstellungenZeile.tsx/EinstellungenCheckboxZeile.tsx (siehe
// dort – Vereinheitlichung der Zeilenhöhe/-abstände, vormals hier per lokal
// duplizierten Wrapper-Divs/Labels). Die Schriftgröße-Zeile (Slider) bleibt
// bewusst eigenständig: sie hat mit alignItems: baseline und einem <span>
// statt Select/Checkbox ein eigenes, nicht wiederverwendbares Muster.
// Ebenso "Lesbare Zeilenlänge": Checkbox+Label links UND Select rechts in
// derselben Zeile – EinstellungenZeile deckt das über ihr generisches
// label-ReactNode ab, ohne dass diese eine Zeile aus dem gemeinsamen Muster
// herausfallen müsste (siehe Absprache).

import { Checkbox } from '@/components/bedienbausteine/checkbox/checkbox.index';
import {
  RANDBREITE_OPTIONEN,
  SCHRIFTGROESSE_SCHRITT,
  SCHRIFTGROESSE_WERTE,
  type Schriftart,
  type Randbreite,
  type Skalierungsstufe,
  type LesbareZeilenlaengeBreite,
} from '@/lib/stil/gesetzTextDarstellung';
import type { Farbwahl } from '@/lib/einstellungen/einstellungen.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { pxSkaliert } from '@/lib/stil/paddingRollen';
import { mindestBedienflaeche } from '@/lib/stil/bedienflaeche';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { FarbAuswahlDropdown } from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';
import {
  EinstellungenZeile,
  EinstellungenCheckboxZeile,
  EinstellungenSelect,
} from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';

const SCHRIFTART_OPTIONEN: { wert: Schriftart; label: string }[] = [
  { wert: 'sans', label: 'Standard' },
  { wert: 'serif', label: 'Mit Serifen' },
];

const ZEILENLAENGE_OPTIONEN: { wert: LesbareZeilenlaengeBreite; label: string }[] = [
  { wert: 'schmal', label: 'Schmal' },
  { wert: 'normal', label: 'Normal' },
  { wert: 'breit', label: 'Breit' },
];

// Deutsches Zahlenformat ("1,2" statt "1.2") – Labels bewusst als Literal
// hinterlegt statt über Intl.NumberFormat generiert: bei dieser festen,
// kleinen Werteliste ist das genauso korrekt und ohne Formatierungs-
// Randfälle (z.B. Rundung) auf einen Blick nachvollziehbar.
const ZEILENABSTAND_OPTIONEN: { wert: number; label: string }[] = [
  { wert: 1.0, label: '1,0' },
  { wert: 1.1, label: '1,1' },
  { wert: 1.2, label: '1,2' },
  { wert: 1.3, label: '1,3' },
  { wert: 1.4, label: '1,4' },
  { wert: 1.6, label: '1,6' },
  { wert: 1.8, label: '1,8' },
  { wert: 2.0, label: '2,0' },
];

const STRUKTURLEISTE_OPTIONEN: { wert: Skalierungsstufe; label: string }[] = [
  { wert: 'klein', label: 'Klein' },
  { wert: 'normal', label: 'Normal' },
  { wert: 'gross', label: 'Groß' },
];

// Die festen Auswahlreihen haben denselben Plaintext-Anzeigevertrag.
function zeigeOptionen(optionen: readonly { wert: string | number; label: string }[]) {
  return optionen.map(({ wert, label }) => (
    <TextAnzeige element="option" key={wert} value={wert} text={label} />
  ));
}

interface GesetzestextAbschnittProps {
  schriftgroesse: number;
  onSchriftgroesseAendern: (wert: number) => void;
  schriftart: Schriftart;
  onSchriftartAendern: (wert: Schriftart) => void;
  zeilenabstand: number;
  onZeilenabstandAendern: (wert: number) => void;
  satzNeuZeile: boolean;
  onSatzNeuZeileAendern: (wert: boolean) => void;
  blocksatz: boolean;
  onBlocksatzAendern: (wert: boolean) => void;
  silbentrennung: boolean;
  onSilbentrennungAendern: (wert: boolean) => void;
  randbreite: Randbreite;
  onRandbreiteAendern: (wert: Randbreite) => void;
  lesbareZeilenlaenge: boolean;
  onLesbareZeilenlaengeAendern: (wert: boolean) => void;
  lesbareZeilenlaengeBreite: LesbareZeilenlaengeBreite;
  onLesbareZeilenlaengeBreiteAendern: (wert: LesbareZeilenlaengeBreite) => void;
  strukturKontextLeisteGroesse: Skalierungsstufe;
  onStrukturKontextLeisteGroesseAendern: (wert: Skalierungsstufe) => void;
  gesetzestextAkzentfarbe: Farbwahl;
  onGesetzestextAkzentfarbeAendern: (wert: Farbwahl) => void;
}

export function GesetzestextAbschnitt({
  schriftgroesse,
  onSchriftgroesseAendern,
  schriftart,
  onSchriftartAendern,
  zeilenabstand,
  onZeilenabstandAendern,
  satzNeuZeile,
  onSatzNeuZeileAendern,
  blocksatz,
  onBlocksatzAendern,
  silbentrennung,
  onSilbentrennungAendern,
  randbreite,
  onRandbreiteAendern,
  lesbareZeilenlaenge,
  onLesbareZeilenlaengeAendern,
  lesbareZeilenlaengeBreite,
  onLesbareZeilenlaengeBreiteAendern,
  strukturKontextLeisteGroesse,
  onStrukturKontextLeisteGroesseAendern,
  gesetzestextAkzentfarbe,
  onGesetzestextAkzentfarbeAendern,
}: GesetzestextAbschnittProps) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const schriftgroessenBereich = SCHRIFTGROESSE_WERTE[plattformart];
  const abstandRollen = useAbstandRollen();
  return (
    <>
      {/* --- Schriftgröße --- (eigenständiges Muster, siehe Kopfkommentar) */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          marginTop: pxSkaliert(10, uiFaktor),
        }}
      >
        <TextAnzeige
          element="label"
          htmlFor="schriftgroesse-slider"
          style={{ ...textRollen.standardtext }}
          text="Schriftgröße"
        />
        <TextAnzeige style={textRollen.reglerWert} text={String(schriftgroesse)} />
      </div>

      <input
        id="schriftgroesse-slider"
        type="range"
        min={schriftgroessenBereich.min}
        max={schriftgroessenBereich.max}
        step={SCHRIFTGROESSE_SCHRITT}
        value={schriftgroesse}
        onChange={(e) => onSchriftgroesseAendern(Number(e.target.value))}
        style={
          plattformart === 'mobile'
            ? { width: '100%', height: mindestBedienflaeche(uiFaktor), margin: 0 }
            : { width: '100%' }
        }
      />

      {/* --- Schriftart --- */}
      <EinstellungenZeile
        label={
          <TextAnzeige
            element="label"
            htmlFor="schriftart-select"
            style={{ ...textRollen.standardtext }}
            text="Schriftart"
          />
        }
      >
        <EinstellungenSelect
          id="schriftart-select"
          value={schriftart}
          onChange={(e) => onSchriftartAendern(e.target.value as Schriftart)}
        >
          {zeigeOptionen(SCHRIFTART_OPTIONEN)}
        </EinstellungenSelect>
      </EinstellungenZeile>

      {/* --- Zeilenabstand --- */}
      <EinstellungenZeile
        label={
          <TextAnzeige
            element="label"
            htmlFor="zeilenabstand-select"
            style={{ ...textRollen.standardtext }}
            text="Zeilenabstand"
          />
        }
      >
        <EinstellungenSelect
          id="zeilenabstand-select"
          value={zeilenabstand}
          onChange={(e) => onZeilenabstandAendern(Number(e.target.value))}
        >
          {zeigeOptionen(ZEILENABSTAND_OPTIONEN)}
        </EinstellungenSelect>
      </EinstellungenZeile>

      <EinstellungenCheckboxZeile
        checked={satzNeuZeile}
        onChange={onSatzNeuZeileAendern}
        text="Neue Zeile für jeden Satz"
      />

      <EinstellungenCheckboxZeile
        checked={blocksatz}
        onChange={onBlocksatzAendern}
        text="Blocksatz"
      />

      <EinstellungenCheckboxZeile
        checked={silbentrennung}
        onChange={onSilbentrennungAendern}
        text="Automatische Silbentrennung"
      />

      {/* --- Lesbare Zeilenlänge --- (Sonderfall: Checkbox+Label links,
          Select rechts – siehe Kopfkommentar) */}
      <EinstellungenZeile
        label={
          <label
            style={{
              ...textRollen.standardtext,
              display: 'flex',
              alignItems: 'center',
              gap: abstandRollen.standard,
              cursor: 'pointer',
            }}
          >
            <Checkbox checked={lesbareZeilenlaenge} onChange={onLesbareZeilenlaengeAendern} />
            <TextAnzeige id="zeilenlaenge-beschriftung" text="Lesbare Zeilenlänge" />
          </label>
        }
      >
        <EinstellungenSelect
          id="zeilenlaenge-select"
          aria-labelledby="zeilenlaenge-beschriftung"
          value={lesbareZeilenlaengeBreite}
          disabled={!lesbareZeilenlaenge}
          onChange={(e) =>
            onLesbareZeilenlaengeBreiteAendern(e.target.value as LesbareZeilenlaengeBreite)
          }
          style={{ opacity: lesbareZeilenlaenge ? 1 : 0.5 }}
        >
          {zeigeOptionen(ZEILENLAENGE_OPTIONEN)}
        </EinstellungenSelect>
      </EinstellungenZeile>

      {/* --- Randbreite --- */}
      <EinstellungenZeile
        label={
          <TextAnzeige
            element="label"
            htmlFor="randbreite-select"
            style={{ ...textRollen.standardtext }}
            text="Randbreite"
          />
        }
      >
        <EinstellungenSelect
          id="randbreite-select"
          value={randbreite}
          onChange={(e) => onRandbreiteAendern(e.target.value as Randbreite)}
        >
          {zeigeOptionen(RANDBREITE_OPTIONEN)}
        </EinstellungenSelect>
      </EinstellungenZeile>

      {/* --- Größe der Kontextleiste --- (vormals in UiGroesseAbschnitt.tsx,
          thematisch näher an den übrigen Gesetzestext-Darstellungsoptionen
          als an "Größe der Bedienelemente" in Allgemein) */}
      <EinstellungenZeile
        label={
          <TextAnzeige
            element="label"
            htmlFor="strukturleiste-select"
            style={{ ...textRollen.standardtext }}
            text="Größe der Kontextleiste"
          />
        }
      >
        <EinstellungenSelect
          id="strukturleiste-select"
          value={strukturKontextLeisteGroesse}
          onChange={(e) =>
            onStrukturKontextLeisteGroesseAendern(e.target.value as Skalierungsstufe)
          }
        >
          {zeigeOptionen(STRUKTURLEISTE_OPTIONEN)}
        </EinstellungenSelect>
      </EinstellungenZeile>

      {/* --- Gesetzestext-Akzentfarbe --- (vormals in
          VerhaltenAbschnitt.tsx) */}
      <EinstellungenZeile
        label={
          <TextAnzeige
            element="label"
            htmlFor="gesetzestext-akzent-select"
            style={{ ...textRollen.standardtext }}
            text="Akzentfarbe für Gesetze"
          />
        }
      >
        <FarbAuswahlDropdown
          id="gesetzestext-akzent-select"
          wert={gesetzestextAkzentfarbe}
          onAendern={onGesetzestextAkzentfarbeAendern}
          previewVar="--aktiv-element"
        />
      </EinstellungenZeile>
    </>
  );
}
