// Gesetzesinformation.tsx
// Gemeinsame Metadaten und Umfangskennzahlen zur Desktop- und Mobile-Anzeige.
import { OverlayTrennlinie } from '@/components/overlay-rahmen/overlay-rahmen.index';
import { formatFassung } from '@/lib/domain/gesetz/gesetzInfos';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useMemo } from 'react';
import type {
  GesetzDarstellung,
  NormDarstellung,
  ListenEintragDarstellung,
} from '@/lib/domain/gesetz/gesetzTypes';
import {
  normKurzzeilenTitel,
  gesetzNormen,
} from '@/lib/domain/gesetz/darstellung/gesetzDarstellungAuswertung';
import { formatDatumLang, formatAusfertigung } from '@/lib/utils/datumFormat';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { pxSkaliert } from '@/lib/stil/paddingRollen';
import { messeSync } from '@/lib/utils/perfMessung';
import { normgeberAnzeigename } from '@/lib/domain/gesetz/normgeber';

const MIT_BUCHSTABE_RE = /\d[a-zA-Z]/;

/** Ermittelt die drei Umfangskennzahlen in einem Durchlauf. */
function berechneUmfang(gesetz: GesetzDarstellung) {
  let aktivNormen = 0,
    mitBuchstabe = 0,
    zeichen = 0;
  for (const norm of gesetzNormen(gesetz)) {
    if (normKurzzeilenTitel(norm) === undefined) aktivNormen++;
    if (MIT_BUCHSTABE_RE.test(norm.bezeichnung)) mitBuchstabe++;
    zeichen += normZeichen(norm);
  }
  return { aktivNormen, mitBuchstabe, zeichen };
}

function normZeichen(norm: NormDarstellung): number {
  return norm.absaetze.reduce(
    (s, abs) =>
      s +
      abs.saetze.reduce(
        (s2, satz) =>
          s2 +
          satz.text.length +
          (satz.fortsetzung?.length ?? 0) +
          satz.eintraege.reduce((s3, e) => s3 + eintragZeichen(e), 0),
        0,
      ),
    0,
  );
}

function eintragZeichen(e: ListenEintragDarstellung): number {
  return (
    e.text.length +
    (e.fortsetzung?.length ?? 0) +
    e.untereintraege.reduce((s, u) => s + eintragZeichen(u), 0)
  );
}

/** Zahl mit Tausenderpunkt formatieren */
function formatZahl(n: number): string {
  return new Intl.NumberFormat('de-DE').format(n);
}

export function Gesetzesinformation({
  gesetz,
  umbrechbar = false,
}: {
  gesetz: GesetzDarstellung;
  umbrechbar?: boolean;
}) {
  const uiFaktor = useUiSkalierungsFaktor();
  const { aktivNormen, mitBuchstabe, zeichen } = useMemo(
    () => messeSync('gesetzInfo.umfang', () => berechneUmfang(gesetz)),
    [gesetz],
  );

  const fundstelle = gesetz.fundstelle?.trim();
  const hatDatum: boolean = !!(
    gesetz.ausfertigung ||
    gesetz.neugefasst ||
    gesetz.fassung ||
    gesetz.aenderungsvermerk
  );

  const datenquellenwert = gesetz.datenquelle?.name || gesetz.datenquelle?.url;

  return (
    <>
      {/* Bezeichnung */}
      <Abschnitt titel="Bezeichnung" />
      {gesetz.langtitel && (
        <Zeile umbrechbar={umbrechbar} label="Langtitel" wert={gesetz.langtitel} mehrzeilig />
      )}
      <Zeile umbrechbar={umbrechbar} label="Kurztitel" wert={gesetz.kurztitel} />
      <Zeile
        umbrechbar={umbrechbar}
        label="Normgeber"
        wert={normgeberAnzeigename(gesetz.normgeber)}
      />

      {/* Fundstelle */}
      {(!!fundstelle || hatDatum) && (
        <>
          <OverlayTrennlinie style={{ marginTop: pxSkaliert(12, uiFaktor) }} />
          <Abschnitt titel="Fundstelle" />
          {!!fundstelle && (
            <Zeile umbrechbar={umbrechbar} label="Fundstelle" wert={fundstelle} mehrzeilig />
          )}
          {!!gesetz.ausfertigung && (
            <Zeile
              umbrechbar={umbrechbar}
              label="Ausgefertigt"
              wert={formatAusfertigung(gesetz.ausfertigung)}
            />
          )}
          {!!gesetz.neugefasst && (
            <Zeile umbrechbar={umbrechbar} label="Neufassung" wert={gesetz.neugefasst} />
          )}
          {!!gesetz.fassung && (
            <Zeile umbrechbar={umbrechbar} label="Fassung" wert={formatFassung(gesetz.fassung)} />
          )}
          {!!gesetz.aenderungsvermerk && (
            <Zeile
              umbrechbar={umbrechbar}
              label="Letzte Änderung"
              wert={gesetz.aenderungsvermerk}
            />
          )}
        </>
      )}

      {/* Umfang */}
      <OverlayTrennlinie style={{ marginTop: pxSkaliert(12, uiFaktor) }} />
      <Abschnitt titel="Umfang" />
      <Zeile umbrechbar={umbrechbar} label="Normen" wert={String(aktivNormen)} />
      {mitBuchstabe > 0 && (
        <Zeile umbrechbar={umbrechbar} label="Mit Buchstabe" wert={String(mitBuchstabe)} />
      )}
      <Zeile umbrechbar={umbrechbar} label="Zeichen" wert={formatZahl(zeichen)} />

      {/* Import */}
      <OverlayTrennlinie style={{ marginTop: pxSkaliert(12, uiFaktor) }} />
      <Abschnitt titel="Import" />
      {!!datenquellenwert && (
        <Zeile umbrechbar={umbrechbar} label="Datenquelle" wert={datenquellenwert} />
      )}
      <Zeile
        umbrechbar={umbrechbar}
        label="Zuletzt geprüft"
        wert={gesetz.quellabrufzeit ? formatDatumLang(gesetz.quellabrufzeit) : 'unbekannt'}
      />
      <Zeile
        umbrechbar={umbrechbar}
        label="Letzte Neuerung"
        wert={gesetz.letzteNeuerung ? formatDatumLang(gesetz.letzteNeuerung) : 'unbekannt'}
      />
      {!!gesetz.importweg && (
        <Zeile
          umbrechbar={umbrechbar}
          label="Importweg"
          wert={gesetz.importweg === 'datenbank' ? 'LexLata-Datenbank' : 'Originalquelle'}
        />
      )}
    </>
  );
}

function Abschnitt({ titel }: { titel: string }) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  return (
    <TextAnzeige
      element="div"
      text={titel}
      style={{
        ...textRollen.abschnittsUeberschrift,
        paddingTop: pxSkaliert(16, uiFaktor),
        paddingBottom: pxSkaliert(4, uiFaktor),
      }}
    />
  );
}

function Zeile({
  label,
  wert,
  mehrzeilig = false,
  umbrechbar,
}: {
  label: string;
  wert: string;
  mehrzeilig?: boolean;
  umbrechbar: boolean;
}) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  return (
    <div
      style={{
        display: 'flex',
        alignItems: mehrzeilig ? 'flex-start' : 'baseline',
        gap: 0,
        ...(umbrechbar && { flexWrap: 'wrap' }),
        padding: `${pxSkaliert(3, uiFaktor)}px 0`,
      }}
    >
      <TextAnzeige
        text={label}
        style={{
          ...textRollen.standardtext,
          width: pxSkaliert(140, uiFaktor),
          flexShrink: 0,
          ...(umbrechbar && { maxWidth: '100%', overflowWrap: 'anywhere' }),
          color: 'var(--text-sekundaer)',
        }}
      />
      <TextAnzeige
        style={{
          ...textRollen.standardtext,
          flex: 1,
          lineHeight: 1.5,
          ...(umbrechbar && { flexBasis: '12em', minWidth: 0, overflowWrap: 'anywhere' }),
        }}
        text={wert}
      />
    </div>
  );
}
