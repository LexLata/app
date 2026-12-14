// Übernimmt die bereits ermittelte Betriebssystem-Plattform für React-Aufrufer.
import { useEffect, useState } from 'react';
import { holePlattform, plattformFallsBekannt } from '@/lib/plattform/tauriHelpers';

export function usePlattform() {
  const bekannt = plattformFallsBekannt();
  const [aufgeloest, setAufgeloest] = useState(bekannt ?? 'unbekannt');

  useEffect(() => {
    if (bekannt === null) void holePlattform().then(setAufgeloest);
  }, [bekannt]);

  const plattform = bekannt ?? aufgeloest;
  return {
    plattform,
    istMac: plattform === 'macos',
    istWindows: plattform === 'windows',
    istLinux: plattform === 'linux',
  };
}
