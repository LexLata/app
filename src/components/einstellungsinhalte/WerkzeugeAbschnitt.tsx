// WerkzeugeAbschnitt.tsx
// Kategorie „Werkzeuge“: Untergruppe Gesetze (LexLata-Datenbank, automatische Aktualisierung,
// siehe GesetzeAktualisierungAbschnitt.tsx), Untergruppe Markierungen
// (Markierungsfarbe, Markierungen deaktivieren), Untergruppe Seitenleiste(n)
// (plattformbezogen, siehe SeitenleistenAbschnitt.tsx) und Kopieren von Zitaten.
// Die Untergruppen sind rein visuell (keine eigenen Sprungmarken).

import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import type {
  DirektAktualisierungsintervall,
  DatenbankAktualisierungsintervall,
  Farbwahl,
} from '@/lib/einstellungen/einstellungen.index';
import { GesetzeAktualisierungAbschnitt } from './GesetzeAktualisierungAbschnitt';
import { MarkierungenAbschnitt } from './MarkierungenAbschnitt';
import { SeitenleistenAbschnitt, type SeitenleistenOptionen } from './SeitenleistenAbschnitt';
import { ZitatKopierenAbschnitt } from './ZitatKopierenAbschnitt';

interface WerkzeugeAbschnittProps {
  datenbankVerwenden: boolean;
  onDatenbankVerwendenAendern: (wert: boolean) => void;
  datenbankAktualisierungsintervall: DatenbankAktualisierungsintervall;
  onDatenbankAktualisierungsintervallAendern: (wert: DatenbankAktualisierungsintervall) => void;
  direktAktualisierungsintervall: DirektAktualisierungsintervall;
  onDirektAktualisierungsintervallAendern: (wert: DirektAktualisierungsintervall) => void;
  markierungenDeaktiviert: boolean;
  onMarkierungenDeaktiviertAendern: (wert: boolean) => void;
  markierungsfarbe: Farbwahl;
  onMarkierungsfarbeAendern: (wert: Farbwahl) => void;
  /** Plattformbezogene Seitenleistenoptionen. */
  seitenleisten: SeitenleistenOptionen;
  zitatAbkuerzungenAktiv: boolean;
  onZitatAbkuerzungenAktivAendern: (wert: boolean) => void;
  zitatOhnePunkt: boolean;
  onZitatOhnePunktAendern: (wert: boolean) => void;
  zitatRoemischeAbsaetze: boolean;
  onZitatRoemischeAbsaetzeAendern: (wert: boolean) => void;
}

export function WerkzeugeAbschnitt(props: WerkzeugeAbschnittProps) {
  const abstandRollen = useAbstandRollen();
  return (
    <>
      <GesetzeAktualisierungAbschnitt
        datenbankVerwenden={props.datenbankVerwenden}
        onDatenbankVerwendenAendern={props.onDatenbankVerwendenAendern}
        datenbankIntervall={props.datenbankAktualisierungsintervall}
        onDatenbankIntervallAendern={props.onDatenbankAktualisierungsintervallAendern}
        direktIntervall={props.direktAktualisierungsintervall}
        onDirektIntervallAendern={props.onDirektAktualisierungsintervallAendern}
      />
      <MarkierungenAbschnitt
        markierungenDeaktiviert={props.markierungenDeaktiviert}
        onMarkierungenDeaktiviertAendern={props.onMarkierungenDeaktiviertAendern}
        markierungsfarbe={props.markierungsfarbe}
        onMarkierungsfarbeAendern={props.onMarkierungsfarbeAendern}
      />
      <SeitenleistenAbschnitt optionen={props.seitenleisten} />
      <div style={{ marginTop: abstandRollen.abschnitt }}>
        <ZitatKopierenAbschnitt
          abkuerzungenAktiv={props.zitatAbkuerzungenAktiv}
          onAbkuerzungenAktivAendern={props.onZitatAbkuerzungenAktivAendern}
          ohnePunkt={props.zitatOhnePunkt}
          onOhnePunktAendern={props.onZitatOhnePunktAendern}
          roemischeAbsaetze={props.zitatRoemischeAbsaetze}
          onRoemischeAbsaetzeAendern={props.onZitatRoemischeAbsaetzeAendern}
        />
      </div>
    </>
  );
}
