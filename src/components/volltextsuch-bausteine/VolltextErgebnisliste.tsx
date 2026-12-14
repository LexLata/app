// VolltextErgebnisliste.tsx
// Gemeinsame Ergebnisliste des Volltextmodus (Desktop und Mobile): Fortschritt, Wechselzeile,
// Trefferzeilen, weitere Treffer und „Kein Treffer“. Darstellungsvarianten je Plattformart:
// Desktop mit zwei Kontextzeilen, Mausmarkierung, Trennlinie über „weitere Treffer“ und „Kein
// Treffer“ unter der Liste; Mobile mit drei Kontextzeilen, fokussierbaren Zeilen und „Kein
// Treffer“ innerhalb der Liste. Scrollbereich, Tastatur und Zielaktionen stellt der Adapter.
import type { ReactElement } from 'react';
import { Listenzeile } from '@/components/bedienbausteine/listenzeile/listenzeile.index';
import {
  OeffnenWechselangebot,
  SuchleisteKeinErgebnis,
} from '@/components/suchansicht/suchansicht.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import type {
  Volltextsuche,
  Volltexttreffer,
} from '@/hooks/volltextsuch-steuerung/volltextsuch-steuerung.index';
import { zeilePadding } from '@/lib/stil/paddingRollen';
import { VolltextFortschrittshinweis } from './VolltextFortschrittshinweis';
import { VolltextTrefferInhalt } from './VolltextTrefferInhalt';

export interface VolltextErgebnislisteProps {
  suche: Volltextsuche;
  /** Umhüllt den Listeninhalt mit dem Scrollbereich der Plattform; null: keine Zeilen. */
  scrollbereich: (inhalt: ReactElement | null) => ReactElement | null;
  /** Zielaktion nach Klick auf eine Zeile (die Zeile ist dann bereits markiert). */
  onZeileGewaehlt: (index: number) => void;
  /** Nur Mobile: Taste, mit der eine fokussierte Trefferzeile öffnet (neben Leertaste). */
  istOeffnenTaste?: (e: KeyboardEvent) => boolean;
}

export function VolltextErgebnisliste({
  suche,
  scrollbereich,
  onZeileGewaehlt,
  istOeffnenTaste,
}: VolltextErgebnislisteProps) {
  const mobil = useStilPlattformart() === 'mobile';
  const plattformart = useStilPlattformart();
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const { zeilen, tokens, markierterIndex, markiereZeile, hinweise } = suche;

  function waehle(index: number) {
    markiereZeile(index);
    onZeileGewaehlt(index);
  }
  const mausmarkierung = (index: number) => (mobil ? undefined : () => markiereZeile(index));

  const trefferZeilen: ReactElement[] = zeilen.map((zeile, index) =>
    zeile.art === 'oeffnen' ? (
      <OeffnenWechselangebot
        key={zeile.kennung}
        index={index}
        markiert={index === markierterIndex}
        mitTrennlinie={zeilen.length > 1}
        onWechseln={() => waehle(index)}
        onMausBewegung={mausmarkierung(index)}
      />
    ) : (
      <VolltextTrefferZeile
        key={zeile.kennung}
        index={index}
        markiert={index === markierterIndex}
        mobil={mobil}
        onWaehlen={() => waehle(index)}
        onMausBewegung={mausmarkierung(index)}
        istOeffnenTaste={istOeffnenTaste}
        eintrag={zeile.treffer}
        tokens={tokens}
      />
    ),
  );

  const keinTreffer: ReactElement | null =
    hinweise.keinTreffer !== null ? <SuchleisteKeinErgebnis text={hinweise.keinTreffer} /> : null;
  const weitereTreffer: ReactElement | null =
    hinweise.weitereTreffer === null ? null : (
      <TextAnzeige
        element="div"
        style={{
          ...textRollen.hinweistext,
          padding: zeilePadding(uiFaktor, plattformart),
          ...(mobil ? {} : { borderTop: '1px solid var(--rahmen)' }),
        }}
        text={hinweise.weitereTreffer}
      />
    );
  const keinTrefferInListe: ReactElement | null = mobil ? keinTreffer : null;
  const keinTrefferUnterListe: ReactElement | null = mobil ? null : keinTreffer;
  const inhalt: ReactElement | null =
    zeilen.length || keinTrefferInListe ? (
      <>
        {trefferZeilen}
        {weitereTreffer}
        {keinTrefferInListe}
      </>
    ) : null;
  const liste: ReactElement | null = scrollbereich(inhalt);

  return (
    <>
      {hinweise.fortschritt !== null && <VolltextFortschrittshinweis text={hinweise.fortschritt} />}
      {liste}
      {keinTrefferUnterListe}
    </>
  );
}

/** Trefferzeile; Desktop als schlichte Zeile mit Trennlinie, Mobile als fokussierbare Listenzeile. */
function VolltextTrefferZeile({
  index,
  markiert,
  mobil,
  onWaehlen,
  onMausBewegung,
  istOeffnenTaste,
  eintrag,
  tokens,
}: {
  index: number;
  markiert: boolean;
  mobil: boolean;
  onWaehlen: () => void;
  onMausBewegung?: () => void;
  istOeffnenTaste?: (e: KeyboardEvent) => boolean;
  eintrag: Volltexttreffer;
  tokens: string[];
}) {
  const uiFaktor = useUiSkalierungsFaktor();
  if (mobil) {
    return (
      <Listenzeile
        data-idx={index}
        markiert={markiert}
        aktuell={markiert}
        fokussierbar
        onClick={onWaehlen}
        onKeyDown={(e) => {
          if (e.defaultPrevented || e.nativeEvent.isComposing || e.key === 'Process') return;
          const oeffnen = istOeffnenTaste?.(e.nativeEvent) ?? false;
          const leerzeichen = e.key === ' ' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
          if (!oeffnen && !leerzeichen) return;
          e.preventDefault();
          if (!e.repeat) e.currentTarget.click();
        }}
      >
        <div style={{ minWidth: 0 }}>
          <VolltextTrefferInhalt eintrag={eintrag} tokens={tokens} kontextzeilen={3} />
        </div>
      </Listenzeile>
    );
  }
  return (
    <div
      data-idx={index}
      onClick={onWaehlen}
      onMouseMove={onMausBewegung}
      style={{
        padding: zeilePadding(uiFaktor),
        background: markiert ? 'color-mix(in srgb, var(--akzent) 14%, transparent)' : 'transparent',
        cursor: 'pointer',
        transition: 'background 0.08s',
        borderBottom: '1px solid var(--rahmen)',
      }}
    >
      <VolltextTrefferInhalt eintrag={eintrag} tokens={tokens} kontextzeilen={2} />
    </div>
  );
}
