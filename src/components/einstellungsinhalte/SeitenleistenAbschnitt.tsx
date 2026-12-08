// SeitenleistenAbschnitt.tsx
// Untergruppe „Seitenleisten“ der Kategorie Werkzeuge. Die Seitenleisten sind
// plattformbezogen verschieden; die Hülle wählt die Variante über `art`:
// - Desktop (Favoriten-/Lesezeichenleisten): Schriftgröße der Seitenleisten,
//   Tastenkürzel in den Seitenleisten und Leistentausch.
// - Mobile (eine Seitenleiste): Größe Klein/Normal/Groß und Position links.
// Die mobile Seitenleistengröße ist ein fester Wert in CSS-px und wird nicht mit
// dem UI-Faktor skaliert (adaptive Verkleinerung bei wenig Platz übernimmt die
// mobile Ansicht).
//
// Schriftgröße auf Desktop bewusst als Dropdown mit festen Stufen (Absprache:
// stufenlose Werte bringen hier keinen Mehrwert); der Wert bleibt ein number.

import type { ReactElement } from 'react';
import { usePlattform } from '@/hooks/utils/usePlattform';
import { tastenkuerzelAnzeige } from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
import {
  SEITENLEISTEN_GROESSEN,
  type SeitenleistenGroesse,
} from '@/lib/einstellungen/einstellungen.index';
import { UntergruppenUeberschrift } from './UntergruppenUeberschrift';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import {
  EinstellungenZeile,
  EinstellungenCheckboxZeile,
  EinstellungenSelect,
} from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';

// Feste Stufen (Absprache) – Untergrenze bewusst bei 10, da kleinere Werte in
// der Praxis kaum sinnvoll lesbar sind.
const LEISTEN_SCHRIFT_OPTIONEN = [10, 11, 12, 13, 14, 16, 18];

const SEITENLEISTEN_BESCHRIFTUNGEN: Record<SeitenleistenGroesse, string> = {
  36: 'Klein',
  44: 'Normal',
  56: 'Groß',
};

const seitenleistenOptionen: ReactElement[] = SEITENLEISTEN_GROESSEN.map((wert) => (
  <TextAnzeige element="option" key={wert} value={wert} text={SEITENLEISTEN_BESCHRIFTUNGEN[wert]} />
));

/** Seitenleisten des Desktop-Hauptfensters (Favoriten und Lesezeichen). */
interface DesktopSeitenleistenOptionen {
  art: 'desktop';
  leistenSchriftgroesse: number;
  onLeistenSchriftgroesseAendern: (wert: number) => void;
  leistenTauschen: boolean;
  onLeistenTauschenAendern: (wert: boolean) => void;
  seitenleistenTastenkuerzel: boolean;
  onSeitenleistenTastenkuerzelAendern: (wert: boolean) => void;
}

/** Seitenleiste der mobilen App. */
interface MobileSeitenleistenOptionen {
  art: 'mobile';
  seitenleistenGroesse: SeitenleistenGroesse;
  onSeitenleistenGroesseAendern: (wert: SeitenleistenGroesse) => void;
  seitenleisteLinks: boolean;
  onSeitenleisteLinksAendern: (wert: boolean) => void;
}

export type SeitenleistenOptionen = DesktopSeitenleistenOptionen | MobileSeitenleistenOptionen;

export function SeitenleistenAbschnitt({ optionen }: { optionen: SeitenleistenOptionen }) {
  return (
    <>
      <UntergruppenUeberschrift
        text={optionen.art === 'desktop' ? 'Seitenleisten' : 'Seitenleiste'}
      />
      {optionen.art === 'desktop' ? (
        <DesktopSeitenleisten optionen={optionen} />
      ) : (
        <MobileSeitenleiste optionen={optionen} />
      )}
    </>
  );
}

function DesktopSeitenleisten({ optionen }: { optionen: DesktopSeitenleistenOptionen }) {
  const { istMac } = usePlattform();
  const textRollen = useTextRollen();
  const abstandRollen = useAbstandRollen();
  return (
    <>
      <EinstellungenZeile
        marginTop={0}
        label={
          <TextAnzeige
            element="label"
            htmlFor="leisten-schriftgroesse-select"
            style={{ ...textRollen.standardtext }}
            text="Schriftgröße Seitenleisten"
          />
        }
      >
        <EinstellungenSelect
          id="leisten-schriftgroesse-select"
          value={optionen.leistenSchriftgroesse}
          onChange={(e) => optionen.onLeistenSchriftgroesseAendern(Number(e.target.value))}
        >
          {LEISTEN_SCHRIFT_OPTIONEN.map((wert) => (
            <TextAnzeige element="option" key={wert} value={wert} text={String(wert)} />
          ))}
        </EinstellungenSelect>
      </EinstellungenZeile>

      <EinstellungenCheckboxZeile
        checked={optionen.seitenleistenTastenkuerzel}
        onChange={optionen.onSeitenleistenTastenkuerzelAendern}
        text="Tastenkürzel in Seitenleisten aktivieren"
      />
      <TextAnzeige
        element="div"
        style={{ ...textRollen.hinweistext, marginTop: 0, marginBottom: abstandRollen.sehrKompakt }}
        text={`Blendet neben Favoriten und Lesezeichen graue Buchstaben bzw. Ziffern ein und aktiviert die zugehörigen Tastenkürzel: Favoriten öffnen mit Buchstabentasten, Lesezeichen mit ${tastenkuerzelAnzeige('lesezeichen-1-10', istMac)}.`}
      />
      <EinstellungenCheckboxZeile
        checked={optionen.leistenTauschen}
        onChange={optionen.onLeistenTauschenAendern}
        text="Leisten tauschen: Favoriten links, Lesezeichen rechts"
      />
    </>
  );
}

function MobileSeitenleiste({ optionen }: { optionen: MobileSeitenleistenOptionen }) {
  const textRollen = useTextRollen();
  return (
    <>
      <EinstellungenZeile
        marginTop={0}
        label={
          <TextAnzeige
            element="label"
            htmlFor="seitenleistengroesse-select"
            style={textRollen.standardtext}
            text="Seitenleistengröße"
          />
        }
      >
        <EinstellungenSelect
          id="seitenleistengroesse-select"
          value={optionen.seitenleistenGroesse}
          aria-describedby="seitenleistengroesse-hinweis"
          onChange={(e) => {
            const stufe = SEITENLEISTEN_GROESSEN.find((wert) => wert === Number(e.target.value));
            if (stufe) optionen.onSeitenleistenGroesseAendern(stufe);
          }}
        >
          {seitenleistenOptionen}
        </EinstellungenSelect>
      </EinstellungenZeile>
      <TextAnzeige
        element="div"
        id="seitenleistengroesse-hinweis"
        style={{ ...textRollen.hinweistext, marginTop: 0 }}
        text="Bei wenig Platz wird die Seitenleiste automatisch verkleinert."
      />
      <EinstellungenCheckboxZeile
        checked={optionen.seitenleisteLinks}
        onChange={optionen.onSeitenleisteLinksAendern}
        text="Seitenleiste links anzeigen"
      />
    </>
  );
}
