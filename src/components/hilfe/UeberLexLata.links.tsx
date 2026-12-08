// Nur die drei redaktionell festgelegten Adressen des Über-Dialogs sind Links.
import { useState } from 'react';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';

const LINKZIELE = new Map([
  ['lexlata.org', 'https://lexlata.org'],
  ['github.com/LexLata/app', 'https://github.com/LexLata/app'],
  ['lexlata@mailbox.org', 'mailto:lexlata@mailbox.org'],
]);

function UeberLink({ text, url }: { text: string; url: string }) {
  const [fehlgeschlagen, setFehlgeschlagen] = useState(false);
  return (
    <>
      <TextAnzeige
        element="a"
        href={url}
        text={text}
        style={{ color: 'var(--akzent)', textDecoration: 'underline' }}
        onClick={(ereignis) => {
          ereignis.preventDefault();
          setFehlgeschlagen(false);
          void rufeBefehl('ueber_link_oeffnen', { url }).catch(() => setFehlgeschlagen(true));
        }}
      />
      {fehlgeschlagen ? (
        <TextAnzeige role="alert" text=" (Link konnte nicht geöffnet werden.)" />
      ) : null}
    </>
  );
}

export function UeberCode({ text }: { text: string }) {
  const url = LINKZIELE.get(text);
  return url ? <UeberLink text={text} url={url} /> : <TextAnzeige element="code" text={text} />;
}
