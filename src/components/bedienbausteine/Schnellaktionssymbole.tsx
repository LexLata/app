// Schnellaktionssymbole.tsx
// Zeichen der Schnellaktionen (Favorit, Lesezeichen, Öffnen, Auf-/Zuklappen),
// gemeinsam genutzt von den Seitenleisten des Desktops und der mobilen
// Seitenleiste. Die Zeichen erben die Textfarbe (currentColor).

import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useIconGroessen } from '@/hooks/stil/useTextRollen';
import { Star, BookmarkSimple } from '@phosphor-icons/react';

// ---------------------------------------------------------------------------
// Icons (currentColor – erben die Farbe von SeitenleistenIconButton).
// Stern/Lesezeichen nutzen @phosphor-icons/react (Standardformen ohne
// eigene Bedeutung, konsistent mit den übrigen Icons der App). Auf-/
// Zuklappen bleiben bewusst eigene SVGs – die "Pfeilspitzen zueinander/
// voneinander weg"-Metapher gibt es in Phosphors Standard-Katalog so nicht.
// ---------------------------------------------------------------------------

export function SternIcon({ ausgefuellt, groesse }: { ausgefuellt: boolean; groesse?: number }) {
  const iconGroessen = useIconGroessen();
  return (
    <Star
      size={groesse ?? iconGroessen.standard}
      weight={ausgefuellt ? 'fill' : 'regular'}
      aria-hidden="true"
      data-gefuellt={ausgefuellt ? 'true' : undefined}
    />
  );
}

export function LesezeichenIcon({
  ausgefuellt,
  groesse,
}: {
  ausgefuellt: boolean;
  groesse?: number;
}) {
  const iconGroessen = useIconGroessen();
  return (
    <BookmarkSimple
      size={groesse ?? iconGroessen.standard}
      weight={ausgefuellt ? 'fill' : 'regular'}
      aria-hidden="true"
      data-gefuellt={ausgefuellt ? 'true' : undefined}
    />
  );
}

function KlappIcon({
  groesse,
  oben,
  unten,
}: {
  groesse?: number | `${number}em`;
  oben: string;
  unten: string;
}) {
  const iconGroessen = useIconGroessen();
  return (
    <svg
      aria-hidden="true"
      width={groesse ?? iconGroessen.standard}
      height={groesse ?? iconGroessen.standard}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={oben} />
      <path d={unten} />
    </svg>
  );
}

/** Pfeilspitzen zeigen zueinander ("Lücke schließt sich") – Zuklappen. */
export function ZuklappenIcon({ groesse }: { groesse?: number | `${number}em` } = {}) {
  return <KlappIcon groesse={groesse} oben="M4 2.5l4 3 4-3" unten="M4 13.5l4-3 4 3" />;
}

/** Pfeilspitzen zeigen voneinander weg ("Lücke öffnet sich") – Aufklappen. */
export function AufklappenIcon({ groesse }: { groesse?: number } = {}) {
  return <KlappIcon groesse={groesse} oben="M4 5.5l4-3 4 3" unten="M4 10.5l4 3 4-3" />;
}

/** Zeichen für „Gesetz oder Norm öffnen“. */
export function OeffnenIcon({ groesse }: { groesse?: number | `${number}em` } = {}) {
  const iconGroessen = useIconGroessen();
  const groesseIcon = groesse ?? iconGroessen.standard;
  return (
    <span
      aria-hidden="true"
      style={{
        width: groesseIcon,
        height: groesseIcon,
        fontSize: groesseIcon,
        lineHeight: 1,
        fontWeight: 'bold',
        textAlign: 'center',
        flexShrink: 0,
      }}
    >
      <TextAnzeige text="§" />
    </span>
  );
}
