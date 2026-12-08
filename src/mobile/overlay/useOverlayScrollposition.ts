// Erfasst den Scrollbereich und weitere Oberflächenwerte einer Overlay-Ebene und setzt
// die Scrollposition beim Wiederöffnen.
import { useLayoutEffect, useRef } from 'react';
import { useOverlayEbene } from './stapel/overlayEbene';
import type { OverlayOberflaeche } from './stapel/useOverlaySteuerung';

export function useOverlayScrollposition(
  bereit = true,
  { suchtext, meldung, ohneAktivesGesetz }: Omit<OverlayOberflaeche, 'scrollposition'> = {},
) {
  const viewport = useRef<HTMLDivElement>(null);
  const { ebene } = useOverlayEbene();
  const id = ebene?.id;
  const position = ebene?.oberflaeche?.scrollposition;
  const registriere = ebene?.steuerung.registriereOberflaeche;
  const gesetzt = useRef(false);

  useLayoutEffect(() => {
    if (!registriere || id === undefined || !viewport.current) return;
    return registriere(id, () => ({
      scrollposition: viewport.current?.scrollTop ?? 0,
      suchtext,
      ...(meldung ? { meldung } : {}),
      ...(ohneAktivesGesetz ? { ohneAktivesGesetz } : {}),
    }));
  }, [registriere, id, viewport, suchtext, meldung, ohneAktivesGesetz]);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!bereit || gesetzt.current || !element || position === undefined) return;
    const scrollbereich = element.scrollHeight - element.clientHeight;
    element.scrollTop = Math.max(0, Math.min(position, scrollbereich));
    gesetzt.current = true;
  }, [bereit, position, viewport]);

  return viewport;
}
