// Gemeinsamer Über-Text mit App-Version und erst bei Bedarf geladenen Drittlizenzen.
import ueberText from './ueber.md?raw';
import { useEffect, useId, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { CaretDown, CaretRight } from '@phosphor-icons/react';
import { TextAnzeige, TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { parseMiniMarkdown } from '@/lib/utils/miniMarkdown';
import { MarkdownBloecke } from './MarkdownBloecke';
import { UeberCode } from './UeberLexLata.links';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';

const [titelBlock, ...restBloecke] = parseMiniMarkdown(ueberText);
const titelBloecke = titelBlock ? [titelBlock] : [];

type IstOffen = () => boolean;
const immerOffen = () => true;

function Drittlizenzen({ istOffen }: { istOffen: IstOffen }) {
  const textRollen = useTextRollen();
  const buttonRollen = useButtonRollen();
  const abstandRollen = useAbstandRollen();
  const [offen, setOffen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [fehlgeschlagen, setFehlgeschlagen] = useState(false);
  const textId = useId();
  useEffect(() => {
    if (!offen || text !== null || !istOffen()) return;
    let aktiv = true;
    void import('@/../THIRD-PARTY-LICENSES?raw').then(
      (modul) => {
        if (aktiv && istOffen()) setText(modul.default);
      },
      () => {
        if (aktiv && istOffen()) setFehlgeschlagen(true);
      },
    );
    return () => {
      aktiv = false;
    };
  }, [offen, text, istOffen]);
  const Pfeil = offen ? CaretDown : CaretRight;
  return (
    <section>
      <TextAttributElement
        element="button"
        type="button"
        aria-expanded={offen}
        aria-controls={textId}
        onClick={() => {
          setFehlgeschlagen(false);
          setOffen((wert) => !wert);
        }}
        style={{
          ...buttonRollen.sekundaer(),
          display: 'inline-flex',
          alignItems: 'center',
          gap: abstandRollen.kompakt,
        }}
      >
        <Pfeil size="1em" aria-hidden="true" />
        <TextAnzeige text="Drittlizenzen" />
      </TextAttributElement>
      {offen ? (
        <TextAnzeige
          element="pre"
          id={textId}
          text={
            text ??
            (fehlgeschlagen ? 'Drittlizenzen konnten nicht geladen werden.' : 'Wird geladen …')
          }
          style={{ ...textRollen.hinweistext, whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}
        />
      ) : null}
    </section>
  );
}

export function UeberLexLata({
  istOffen = immerOffen,
  titelImRahmen = false,
}: {
  istOffen?: IstOffen;
  titelImRahmen?: boolean;
}) {
  const textRollen = useTextRollen();
  const [version, setVersion] = useState<string | null>(null);
  const [fehlgeschlagen, setFehlgeschlagen] = useState(false);
  useEffect(() => {
    let aktiv = true;
    void getVersion().then(
      (wert) => {
        if (aktiv && istOffen()) setVersion(wert);
      },
      () => {
        if (aktiv && istOffen()) setFehlgeschlagen(true);
      },
    );
    return () => {
      aktiv = false;
    };
  }, [istOffen]);
  return (
    <>
      {titelImRahmen ? null : <MarkdownBloecke bloecke={titelBloecke} />}
      {version !== null || fehlgeschlagen ? (
        <p style={{ ...textRollen.hinweistext, margin: 0 }}>
          <TextAnzeige
            text={
              version !== null ? `Version ${version}` : 'Version konnte nicht ermittelt werden.'
            }
          />
        </p>
      ) : null}
      <MarkdownBloecke bloecke={restBloecke} CodeDarstellung={UeberCode} />
      <Drittlizenzen istOffen={istOffen} />
    </>
  );
}
