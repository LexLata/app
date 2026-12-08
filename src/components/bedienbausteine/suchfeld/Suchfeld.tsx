// Suchfeld.tsx
// Einzeiliges umrandetes Suchfeld für Listenoverlays (Gesetzesübersicht,
// Aktualisieren) und später das mobile Öffnen. Stil aus dem gemeinsamen
// Eingabefeld-Grundstil (eingabefeldStile.suchfeld); keine Autokorrektur,
// keine automatische Großschreibung, keine Rechtschreibprüfung.
import type { RefObject } from 'react';
import { TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { useEingabefeldStile } from '@/hooks/stil/useEingabefeldStile';

interface SuchfeldProps {
  value: string;
  onChange: (wert: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  platzhalter: string;
  beschriftung?: string;
}

export function Suchfeld({ value, onChange, inputRef, platzhalter, beschriftung }: SuchfeldProps) {
  const eingabefeldStile = useEingabefeldStile();
  return (
    <TextAttributElement
      element="input"
      ref={inputRef}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={platzhalter}
      aria-label={beschriftung}
      autoCorrect="off"
      autoCapitalize="none"
      spellCheck={false}
      style={eingabefeldStile.suchfeld()}
    />
  );
}
