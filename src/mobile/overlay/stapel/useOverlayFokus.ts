// Merkt den Auslöser einer Overlayebene und setzt den Fokus nach dem Schließen zurück.
import { useEffect, useMemo, useRef } from 'react';

type Fokusursprung = {
  lies: () => Element | null;
  kennung?: string;
};

function erfasseFokusursprung(): Fokusursprung {
  const element = document.activeElement;
  return { lies: () => element, kennung: element?.getAttribute('data-fokusursprung') ?? undefined };
}

function findeFokusursprung(id: number, kennung: string): Element | null {
  const ebene = document.querySelector(`[data-overlay-id="${id}"]:not([inert])`);
  if (!ebene) return null;
  const ziele = ebene.querySelectorAll('[data-fokusursprung]');
  return (
    [...ziele].find((ziel) => ziel.getAttribute('data-fokusursprung') === kennung) ??
    ebene.querySelector('[role="dialog"]')
  );
}

export function useOverlayFokus(stapel: readonly { id: number }[]) {
  const urspruenge = useRef(new Map<number, Fokusursprung>());
  const wiederherzustellen = useRef<Fokusursprung | null>(null);

  useEffect(() => {
    const ziel = wiederherzustellen.current?.lies();
    wiederherzustellen.current = null;
    if (ziel instanceof HTMLElement && ziel.isConnected && !ziel.closest('[inert]')) {
      if (ziel.closest('[data-fokus-ohne-scroll]')) ziel.focus({ preventScroll: true });
      else ziel.focus();
    }
  }, [stapel]);

  return useMemo(
    () => ({
      liesKennung: (id: number) => urspruenge.current.get(id)?.kennung,
      merkeAktivesElement(id: number) {
        urspruenge.current.set(id, erfasseFokusursprung());
      },
      uebertrageUrsprung(quelle: number, ziel: number) {
        const ursprung = urspruenge.current.get(quelle);
        if (ursprung) urspruenge.current.set(ziel, ursprung);
        urspruenge.current.delete(quelle);
      },
      planeWiederherstellung(entfernt: readonly { id: number }[]) {
        // Bei einem geschlossenen Stapel gilt der Ursprung seiner untersten Ebene.
        if (entfernt[0])
          wiederherzustellen.current = urspruenge.current.get(entfernt[0].id) ?? null;
        for (const { id } of entfernt) urspruenge.current.delete(id);
      },
      merkeWiederhergestellteEbenen(
        untersteAlteId: number | undefined,
        neu: readonly { id: number }[],
        oberflaechen: readonly { fokuskennung?: string }[],
      ) {
        const ursprung =
          untersteAlteId === undefined
            ? erfasseFokusursprung()
            : urspruenge.current.get(untersteAlteId);
        if (neu[0] && ursprung) urspruenge.current.set(neu[0].id, ursprung);
        // Für geschachtelte Ebenen gilt der Auslöser im neu gerenderten Overlay.
        neu.forEach(({ id }, index) => {
          const fokuskennung = oberflaechen[index]?.fokuskennung;
          const darunter = neu[index - 1];
          if (darunter && fokuskennung) {
            urspruenge.current.set(id, {
              kennung: fokuskennung,
              lies: () => findeFokusursprung(darunter.id, fokuskennung),
            });
          }
        });
      },
    }),
    [],
  );
}
