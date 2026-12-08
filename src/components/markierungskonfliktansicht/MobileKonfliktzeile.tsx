// Fokussierbare Konfliktzeile für Touch, Tastatur und Rückkehr in die Übersicht.
import type { ReactElement } from 'react';
import { Listenzeile } from '@/components/bedienbausteine/listenzeile/listenzeile.index';

export function MobileKonfliktzeile({
  fokuskennung,
  ausgewaehlt,
  aufgeklappt,
  onClick,
  children,
}: {
  fokuskennung?: string;
  ausgewaehlt: boolean;
  aufgeklappt?: boolean;
  onClick: () => void;
  children: ReactElement;
}) {
  return (
    <Listenzeile
      data-fokusursprung={fokuskennung}
      markiert={ausgewaehlt}
      aufgeklappt={aufgeklappt}
      fokussierbar
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        onClick();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        if (!event.repeat) event.currentTarget.click();
      }}
    >
      {children}
    </Listenzeile>
  );
}
