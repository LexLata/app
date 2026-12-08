// EinstellungenSelect.tsx
// Stellt das einheitliche Auswahlfeld für die Einstellungen bereit.

import { TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import type { CSSProperties, ComponentPropsWithRef, ReactElement } from 'react';
import { useEingabefeldStile } from '@/hooks/stil/useEingabefeldStile';

type EinstellungenSelectProps = Omit<
  ComponentPropsWithRef<'select'>,
  'children' | 'dangerouslySetInnerHTML'
> & {
  children: ReactElement | ReactElement[];
  dangerouslySetInnerHTML?: never;
};

/** Einheitliches natives Auswahlfeld für Einstellungszeilen. */
export function EinstellungenSelect({
  style,
  disabled,
  children,
  dangerouslySetInnerHTML,
  ...props
}: EinstellungenSelectProps) {
  // Auch bei dynamischen Fremdprops dürfen HTML-Texte die Optionsanzeige nicht umgehen.
  void dangerouslySetInnerHTML;
  const basisStil: CSSProperties = useEingabefeldStile().auswahl(disabled);

  return (
    <TextAttributElement
      {...props}
      element="select"
      disabled={disabled}
      style={{ ...basisStil, ...style }}
    >
      {children}
    </TextAttributElement>
  );
}
