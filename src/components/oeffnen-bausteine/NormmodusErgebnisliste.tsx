// NormmodusErgebnisliste.tsx
// Gemeinsame Ergebnisliste des Normmodus (Desktop und Mobile): Start-, Status- und Suchhinweise,
// Trefferzeilen, Wechselangebot und „Kein Treffer“. Darstellungsvarianten je Plattformart:
// Desktop mit Trennlinien, Mausmarkierung und „Kein Treffer“ unter der Liste; Mobile mit
// „Kein Treffer“ innerhalb der Liste. Scrollbereich und Zielaktionen stellt der Adapter.
import type { ReactElement } from 'react';
import { OverlayTrennlinie } from '@/components/overlay-rahmen/overlay-rahmen.index';
import {
  SuchleisteKeinErgebnis,
  VolltextWechselangebot,
} from '@/components/suchansicht/suchansicht.index';
import { useStilPlattformart } from '@/hooks/einstellungen/useUiGroesse';
import type { NormmodusAuswahl } from '@/hooks/oeffnen-treffer/oeffnen-treffer.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzeskurzbefehl } from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import { OeffnenImportstatus } from './OeffnenImportstatus';
import { OeffnenSuchhinweise } from './OeffnenSuchhinweise';
import { TrefferZeile } from './OeffnenTrefferZeile';

export interface NormmodusErgebnislisteProps {
  auswahl: NormmodusAuswahl;
  suchtext: string;
  /** Umhüllt den Listeninhalt mit dem Scrollbereich der Plattform; null: keine Zeilen. */
  scrollbereich: (inhalt: ReactElement | null) => ReactElement | null;
  /** Klick bzw. Tippen auf eine Zeile (Markieren und Zielaktion durch den Adapter). */
  onZeileGewaehlt: (index: number) => void;
  /** Gesetzeskurzbefehle (nur Desktop); angezeigt bei reiner Gesetzeseingabe. */
  gesetzeskurzbefehle?: Record<string, Gesetzeskurzbefehl>;
}

export function NormmodusErgebnisliste({
  auswahl,
  suchtext,
  scrollbereich,
  onZeileGewaehlt,
  gesetzeskurzbefehle,
}: NormmodusErgebnislisteProps) {
  const mobil = useStilPlattformart() === 'mobile';
  const { anfrage, zeilen, hinweise, startMeldung, wechselangebot, markierterIndex } = auswahl;
  const nurGesetz = anfrage.normNummer === null && anfrage.erwaegungsgrundNummer === null;

  const trefferZeilen: ReactElement[] = zeilen.map(({ treffer, schluessel }, idx) => {
    // Normauflösung und Gesetzeskurzbefehl gibt es nur für installierte Treffer; Importangebote
    // kennen ihre Normstruktur erst nach dem Import.
    const ziel = treffer.art === 'installiert' ? treffer.norm : undefined;
    const kurzbefehl =
      treffer.art === 'installiert' && nurGesetz && gesetzeskurzbefehle
        ? (gesetzeskurzbefehle[gesetzesreferenzSchluessel(treffer.gesetzesreferenz)] ?? null)
        : null;
    const importzeile = auswahl.importzeile(schluessel);
    const zeile = (
      <TrefferZeile
        key={schluessel}
        idx={idx}
        treffer={treffer}
        markiert={idx === markierterIndex}
        wirdImportiert={importzeile.wirdImportiert}
        hinweis={importzeile.hinweis}
        fehler={importzeile.fehler}
        zielnorm={ziel?.bezeichnung}
        artikelNummer={ziel?.artikelNummer ?? undefined}
        kurzbefehl={kurzbefehl}
        onClick={() => onZeileGewaehlt(idx)}
        onMausBewegung={mobil ? undefined : () => auswahl.markiere(idx)}
      />
    );
    if (mobil) return zeile;
    // Randständige Trennlinie zwischen Trefferzeilen (ohne Einrückung).
    return (
      <div key={schluessel}>
        {zeile}
        {idx < zeilen.length - 1 && <OverlayTrennlinie />}
      </div>
    );
  });

  const keinTreffer: ReactElement | null =
    wechselangebot || !hinweise.keinTreffer ? null : <SuchleisteKeinErgebnis text="Kein Treffer" />;

  const keinTrefferInListe: ReactElement | null = mobil ? keinTreffer : null;
  const keinTrefferUnterListe: ReactElement | null = mobil ? null : keinTreffer;
  const inhalt: ReactElement | null =
    trefferZeilen.length || wechselangebot || keinTrefferInListe ? (
      <>
        {trefferZeilen}
        {wechselangebot ? (
          <VolltextWechselangebot
            suchtext={suchtext}
            markiert={markierterIndex === 0}
            onWechseln={wechselangebot}
          />
        ) : null}
        {keinTrefferInListe}
      </>
    ) : null;
  const liste: ReactElement | null = scrollbereich(inhalt);

  return (
    <>
      {!!startMeldung && <SuchleisteKeinErgebnis text={startMeldung} />}
      <OeffnenImportstatus meldung={auswahl.statusmeldung} />
      <OeffnenSuchhinweise hinweise={hinweise} />
      {liste}
      {keinTrefferUnterListe}
    </>
  );
}
