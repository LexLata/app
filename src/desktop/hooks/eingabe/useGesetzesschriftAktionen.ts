// Verbindet die Desktop-Aktionen für die Gesetzesschrift mit der vorhandenen Einstellung.
import { useEffect } from 'react';
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { SCHRIFTGROESSE_SCHRITT, SCHRIFTGROESSE_WERTE } from '@/lib/stil/gesetzTextDarstellung';
import { setzeAktiv } from '@/desktop/lib/plattform/menu/menu.index';

const { min, max, standard } = SCHRIFTGROESSE_WERTE.desktop;

function aendereGesetzesschrift(aenderung: number | 'standard') {
  const einstellung = einstellungen.schriftgroesse;
  const aktuell = einstellung.lese();
  const neu =
    aenderung === 'standard' ? standard : Math.max(min, Math.min(max, aktuell + aenderung));
  // Der bestehende Zugriff meldet Änderungen erst nach bestätigter Speicherung.
  if (neu !== aktuell) einstellung.schreibe(neu);
}

export function useGesetzesschriftAktionen() {
  useEffect(() => {
    const einstellung = einstellungen.schriftgroesse;
    const meldeMenuezustand = () => {
      const schriftgroesse = einstellung.lese();
      setzeAktiv('gesetzesschrift-vergroessern', schriftgroesse < max);
      setzeAktiv('gesetzesschrift-verkleinern', schriftgroesse > min);
    };
    const abmelden = einstellung.beobachte(meldeMenuezustand);
    meldeMenuezustand();
    return abmelden;
  }, []);

  return {
    gesetzesschriftVergroessern: () => aendereGesetzesschrift(SCHRIFTGROESSE_SCHRITT),
    gesetzesschriftVerkleinern: () => aendereGesetzesschrift(-SCHRIFTGROESSE_SCHRITT),
    gesetzesschriftZuruecksetzen: () => aendereGesetzesschrift('standard'),
  };
}
