// Gemeinsame Normangaben und geschützter Kontext für Volltexttreffer.
import { useMemo } from 'react';
import { TextAnzeige, type HervorhebungsBereich } from '@/components/textanzeige/textanzeige.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { pxSkaliert } from '@/lib/stil/paddingRollen';
import {
  extrahiereKontext,
  type SuchtextEintrag,
} from '@/lib/domain/volltextsuche/volltextsucheLogik';

interface VolltextTrefferInhaltProps {
  eintrag: SuchtextEintrag;
  tokens: string[];
  kontextzeilen: 2 | 3;
}

export function VolltextTrefferInhalt({
  eintrag,
  tokens,
  kontextzeilen,
}: VolltextTrefferInhaltProps) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  const titelUmbricht = kontextzeilen === 3;
  const { titel, titelIstNichtamtlich } = eintrag.norm;
  const kontext = useMemo(() => {
    // Vor der Darstellung wieder zusammenführen: UTF-16-Bereiche beziehen sich
    // auf den unveränderten Ausschnitt einschließlich vorhandener Ellipsen.
    let text = '';
    const hervorhebungen: HervorhebungsBereich[] = [];
    for (const segment of extrahiereKontext(eintrag.volltext, tokens)) {
      const von = text.length;
      text += segment.text;
      if (segment.hervorgehoben) hervorhebungen.push({ von, bis: text.length });
    }
    return { text, hervorhebungen };
  }, [eintrag.volltext, tokens]);

  return (
    <>
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          flexWrap: 'wrap',
          columnGap: abstandRollen.kompakt,
          marginBottom: pxSkaliert(3, uiFaktor),
          minWidth: 0,
        }}
      >
        <TextAnzeige
          text={eintrag.norm.bezeichnung}
          style={{
            ...textRollen.standardtext,
            fontWeight: 700,
            color: 'var(--akzent)',
            overflowWrap: 'anywhere',
            minWidth: 0,
          }}
        />
        <TextAnzeige
          text={eintrag.gesetz.kurztitel}
          style={{
            ...textRollen.standardtextBetont,
            color: 'var(--akzent)',
            overflowWrap: 'anywhere',
            minWidth: 0,
          }}
        />
        {!!titel && (
          <TextAnzeige
            text={titelIstNichtamtlich ? `[${titel}]` : titel}
            style={{
              ...textRollen.standardtext,
              color: 'var(--text-sekundaer)',
              ...(titelUmbricht
                ? { overflowWrap: 'anywhere' }
                : { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),
            }}
          />
        )}
      </div>

      {/* Kontextausschnitt */}
      <TextAnzeige
        element="div"
        text={kontext.text}
        hervorhebungen={kontext.hervorhebungen}
        hervorhebungStil={{ color: 'var(--text-primaer)', fontWeight: 700 }}
        style={{
          ...textRollen.hinweistext,
          lineHeight: 1.5,
          display: '-webkit-box',
          WebkitLineClamp: kontextzeilen,
          overflowWrap: 'anywhere',
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }}
      />
    </>
  );
}
