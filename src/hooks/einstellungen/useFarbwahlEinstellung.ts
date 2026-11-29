// Spiegelt eine gespeicherte Farbwahl in das zugehörige CSS-Datenattribut.
import { useEffect } from 'react';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';
import type { Einstellung, Farbwahl } from '@/lib/einstellungen/einstellungen.index';

export function useFarbwahlEinstellung(einstellung: Einstellung<Farbwahl>, datenAttribut: string) {
  const [wert, setWert] = useEinstellung(einstellung);

  useEffect(() => {
    // eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: useFarbwahlEinstellung setzt ausschließlich data-app-akzent, data-markierungsfarbe oder data-gesetzestext-akzent als CSS-Farbwahl; useFarbwahlEinstellung.test.ts prüft die drei Einstellungshelfer und festen Attribute.
    document.documentElement.setAttribute(datenAttribut, wert);
  }, [datenAttribut, wert]);

  return [wert, setWert] as const;
}
