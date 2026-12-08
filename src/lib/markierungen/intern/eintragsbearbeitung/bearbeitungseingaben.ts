// Ausgangsstelle, Auswahl und bisherige Daten für die Eintragsbearbeitung.
import type { Ausgangsstelle } from '@/lib/domain/app/ausgangsstelle';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { Textstelle } from '@/lib/domain/textpfad/textpfad.index';
import type {
  Elementstand,
  VerweisInhalt,
} from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';

interface MarkierungsEingabe {
  gesetz: Gesetzesreferenz;
  ausgangsstelle: Ausgangsstelle;
  auswahl?: { textstelle: Textstelle; bezugstext: string };
}

interface Bearbeitungsstand {
  textbezug?: { textstelle: Textstelle; bezugstext?: string };
}

export interface KommentarEingabe extends MarkierungsEingabe {
  bearbeiten?: Bearbeitungsstand & {
    vorher: { kommentarText: string; elementstand?: Elementstand };
  };
}

export interface VerweismarkierungEingabe extends MarkierungsEingabe {
  bearbeiten?: Bearbeitungsstand & {
    verweistext: string;
    vorher: { verweisinhalt: VerweisInhalt; elementstand?: Elementstand };
  };
}
