// @vitest-environment jsdom
// GesetzTextScreen.kuerzel.test.tsx
// Mobile Freigabe der Markierungskürzel an die gemeinsame Gesetzestextansicht:
// Cmd/Strg+U und Cmd/Strg+Shift+U nur in der bedienbaren, unüberdeckten
// Textansicht, nicht in Eingabefeldern, während IME-Komposition oder bei bereits
// behandelten Ereignissen. Die Ausführung (nur bei sichtbarer Auswahlleiste,
// gleicher Handler wie die Symbole) prüft useAuswahlkuerzel.test.tsx.
import { act, type ComponentProps } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import {
  GESETZ_TEXT_SCREEN_TESTPROPS,
  textpraeferenzen,
} from '@/test/mobile/gesetzTextScreenTestprops';
import { GesetzTextScreen } from './GesetzTextScreen';

type AnsichtProps = ComponentProps<
  typeof import('@/components/gesetzestextansicht/gesetzestextansicht.index').Gesetzestextansicht
>;
const erhalten: { props: AnsichtProps | null } = vi.hoisted(() => ({ props: null }));
vi.mock('@/components/gesetzestextansicht/gesetzestextansicht.index', () => ({
  Gesetzestextansicht: (props: AnsichtProps) => {
    erhalten.props = props;
    return null;
  },
}));
vi.mock('@/mobile/components/MobileSeitenleiste', () => ({ MobileSeitenleiste: () => null }));

const dom = domTestWurzel();
const gesetz = gesetzMitNormen(['§ 1'], { kurztitel: 'G', langtitel: 'G' });
let eingabe: HTMLInputElement;

beforeEach(() => {
  erhalten.props = null;
  eingabe = document.body.appendChild(document.createElement('input'));
});
afterEach(() => eingabe.remove());

async function rendere(bedienbar: boolean) {
  await act(async () =>
    dom.root.render(
      <GesetzTextScreen
        {...GESETZ_TEXT_SCREEN_TESTPROPS}
        gesetz={gesetz}
        bedienbar={bedienbar}
        seitenleistenGroesse={44}
        seitenleisteLinks={false}
        textDarstellung={textpraeferenzen({ schriftgroesse: 16 })}
      />,
    ),
  );
}

function freigabe(optionen: KeyboardEventInit, vorbehandelt = false) {
  const event = new KeyboardEvent('keydown', { cancelable: true, ...optionen });
  if (vorbehandelt) event.preventDefault();
  const pruefe = erhalten.props?.mobileMarkierungskuerzel;
  if (!pruefe) throw new Error('Freigabe fehlt');
  return pruefe(event);
}

it('gibt beide Markierungskürzel in der bedienbaren Textansicht frei', async () => {
  await rendere(true);
  expect(freigabe({ key: 'u', metaKey: true })).toBe('unterstreichung');
  expect(freigabe({ key: 'U', metaKey: true, shiftKey: true })).toBe('hervorhebung');
  expect(freigabe({ key: 'u' })).toBeNull();
});

it('gibt keine Markierungskürzel in verdeckter Ebene, Eingabe, Komposition oder nach Vorbehandlung frei', async () => {
  await rendere(false);
  expect(freigabe({ key: 'u', metaKey: true })).toBeNull();
  await rendere(true);
  expect(freigabe({ key: 'u', metaKey: true, isComposing: true })).toBeNull();
  expect(freigabe({ key: 'u', metaKey: true }, true)).toBeNull();
  eingabe.focus();
  expect(freigabe({ key: 'u', metaKey: true })).toBeNull();
});
