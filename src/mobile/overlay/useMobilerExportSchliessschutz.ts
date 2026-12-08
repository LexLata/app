// Schützt die Ursprungsebene auch zwischen Ereignisbeginn und React-Render.
import { useRef, useState } from 'react';
import { useOverlayEbene } from './stapel/overlayEbene';

export function useMobilerExportSchliessschutz() {
  const { ebene, aktiv } = useOverlayEbene();
  const laufend = useRef(false);
  const [exportLaeuft, setExportLaeuft] = useState(false);

  async function mitSchliessschutz<T>(exportieren: () => Promise<T>): Promise<T | 'abgebrochen'> {
    if (!aktiv || !ebene || laufend.current || !ebene.steuerung.istOffen(ebene.id)) {
      return 'abgebrochen';
    }
    const { steuerung, id } = ebene;
    laufend.current = true;
    steuerung.meldeVertrag(id, { gesperrt: true });
    setExportLaeuft(true);
    try {
      return await exportieren();
    } finally {
      steuerung.meldeVertrag(id, { gesperrt: false });
      laufend.current = false;
      setExportLaeuft(false);
    }
  }

  return {
    exportLaeuft,
    mitSchliessschutz,
    schliesseUrsprung: () => {
      if (ebene) void ebene.steuerung.schliesseOberste(ebene.id);
    },
  };
}
