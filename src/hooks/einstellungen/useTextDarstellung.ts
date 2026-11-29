// Bindet die Textpräferenzen an React. Die Ansichten bestimmen ihre konkrete Darstellung.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';

export function useTextDarstellung() {
  const [schriftgroesse, setSchriftgroesse] = useEinstellung(einstellungen.schriftgroesse);
  const [leistenSchriftgroesse, setLeistenSchriftgroesse] = useEinstellung(
    einstellungen.leistenSchriftgroesse,
  );
  const [schriftart, setSchriftart] = useEinstellung(einstellungen.schriftart);
  const [zeilenabstand, setZeilenabstand] = useEinstellung(einstellungen.zeilenabstand);
  const [satzNeuZeile, setSatzNeuZeile] = useEinstellung(einstellungen.satzNeuZeile);
  const [blocksatz, setBlocksatz] = useEinstellung(einstellungen.blocksatz);
  const [silbentrennung, setSilbentrennung] = useEinstellung(einstellungen.silbentrennung);
  const [randbreite, setRandbreite] = useEinstellung(einstellungen.randbreite);
  const [strukturKontextLeisteGroesse, setStrukturKontextLeisteGroesse] = useEinstellung(
    einstellungen.strukturKontextLeisteGroesse,
  );
  const [lesbareZeilenlaenge, setLesbareZeilenlaenge] = useEinstellung(
    einstellungen.lesbareZeilenlaenge,
  );
  const [lesbareZeilenlaengeBreite, setLesbareZeilenlaengeBreite] = useEinstellung(
    einstellungen.lesbareZeilenlaengeBreite,
  );

  return {
    schriftgroesse,
    setSchriftgroesse,
    leistenSchriftgroesse,
    setLeistenSchriftgroesse,
    schriftart,
    setSchriftart,
    zeilenabstand,
    setZeilenabstand,
    satzNeuZeile,
    setSatzNeuZeile,
    blocksatz,
    setBlocksatz,
    silbentrennung,
    setSilbentrennung,
    randbreite,
    setRandbreite,
    strukturKontextLeisteGroesse,
    setStrukturKontextLeisteGroesse,
    lesbareZeilenlaenge,
    setLesbareZeilenlaenge,
    lesbareZeilenlaengeBreite,
    setLesbareZeilenlaengeBreite,
  };
}
