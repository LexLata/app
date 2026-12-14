// Overlay-Host mit eigener Sucheingabe wie in der App: Der Suchtext beginnt mit der Vorbelegung,
// folgt einer neuen Vorbelegung und beginnt nach dem Schließen der Suche leer. Ohne eigene
// Auftragskennung gilt wie in der Suchsteuerung je Suchziel ein Auftrag, ohne Suche keiner.
// Overlay 'suche' ohne Suchziel zeigt Norm öffnen.
import { useState, type ComponentProps } from 'react';
import { AppOverlayHost } from '@/desktop/components/hauptfenster/OverlayHost';

type Props = Omit<ComponentProps<typeof AppOverlayHost>, 'sucheingabe' | 'suchziel'> &
  Partial<Pick<ComponentProps<typeof AppOverlayHost>, 'sucheingabe' | 'suchziel'>>;
type Sitzung = Props['suchvorbelegung'] | null;

const NORMMODUS = { modus: 'normmodus' } as const;
const auftragFuer = (ziel: NonNullable<Props['suchziel']>) =>
  ziel.modus === 'normmodus' ? 1 : ziel.bereich === 'aktivesGesetz' ? 2 : 3;
const anfangstext = (sitzung: Sitzung) =>
  sitzung === null ? '' : typeof sitzung === 'string' ? sitzung : sitzung.suchtext;

export function OverlayHostMitSucheingabe({ sucheingabe, ...props }: Props) {
  const suche = props.aktivesOverlay === 'suche' ? (props.suchziel ?? NORMMODUS) : null;
  const sitzung: Sitzung = suche ? props.suchvorbelegung : null;
  const [stand, setStand] = useState(() => ({ sitzung, suchtext: anfangstext(sitzung) }));
  let suchtext = stand.suchtext;
  if (stand.sitzung !== sitzung) {
    suchtext = anfangstext(sitzung);
    setStand({ sitzung, suchtext });
  }
  const eingabe = sucheingabe ?? {
    suchtext,
    setSuchtext: (text: string) => setStand((alt) => ({ ...alt, suchtext: text })),
  };
  const suchauftrag = props.suchauftrag ?? (suche ? auftragFuer(suche) : undefined);
  return (
    <AppOverlayHost {...props} suchziel={suche} suchauftrag={suchauftrag} sucheingabe={eingabe} />
  );
}
