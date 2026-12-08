// WerkzeugeAbschnitt.tsx
// Kategorie „Werkzeuge“: automatische Aktualisierung, Untergruppe Markierungen
// (Markierungsfarbe, Markierungen deaktivieren), Untergruppe Seitenleiste(n)
// (plattformbezogen, siehe SeitenleistenAbschnitt.tsx) und Kopieren von Zitaten.
// Die Untergruppen sind rein visuell (keine eigenen Sprungmarken).

import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import type {
  AutoAktualisierungsIntervall,
  Farbwahl,
} from '@/lib/einstellungen/einstellungen.index';
import { AutoAktualisierungsintervallZeile } from './AutoAktualisierungsintervallZeile';
import { MarkierungenAbschnitt } from './MarkierungenAbschnitt';
import { SeitenleistenAbschnitt, type SeitenleistenOptionen } from './SeitenleistenAbschnitt';
import { ZitatKopierenAbschnitt } from './ZitatKopierenAbschnitt';

interface WerkzeugeAbschnittProps {
  autoAktualisierungsIntervall: AutoAktualisierungsIntervall;
  onAutoAktualisierungsIntervallAendern: (wert: AutoAktualisierungsIntervall) => void;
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
      <AutoAktualisierungsintervallZeile
        id="auto-aktualisierung-select"
        wert={props.autoAktualisierungsIntervall}
        onAendern={props.onAutoAktualisierungsIntervallAendern}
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
