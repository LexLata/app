// Fachliche Startdaten von Kommentaren und Verweisen sowie ihr Desktop-Transport.
import type {
  Gesetzesreferenz,
  NormDarstellung,
  UeberschriftDarstellung,
} from '@/lib/domain/gesetz/gesetzTypes';
import type { Textstelle } from '@/lib/domain/textpfad/textpfad.index';
import type {
  Elementstand,
  VerweisInhalt,
} from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';
import type { Ausgangsstelle } from '@/lib/domain/app/ausgangsstelle';

interface MarkierungsAnfrageKontext {
  gesetz: Gesetzesreferenz;
  ausgangsstelle: Ausgangsstelle;
  /** Aufgelöster Anzeigename, etwa Art. 229 § 2. */
  ausgangsBezeichnung?: string;
  auswahl?: {
    textstelle: Textstelle;
    bezugstext: string;
  };
  /** Startstand für Neuanlagen und deren Konkurrenzbehandlung. Bei Bearbeitung
   *  werden Speicherdaten anhand der frisch geladenen Ausgangsstelle geprüft. */
  aktuellesElement?: NormDarstellung | UeberschriftDarstellung;
}

interface MarkierungBearbeitenBasis {
  /** Ursprünglicher Textbezug zur Identifikation und Anzeige. Bei pauschalen
   *  Markierungen fehlt er, die Textbezug-Checkbox bleibt ausgeblendet. */
  textbezug?: { textstelle: Textstelle; bezugstext?: string };
}

/** Anlage oder Bearbeitung einer Verweismarkierung. */
export interface VerweismarkierungAnfrage extends MarkierungsAnfrageKontext {
  bearbeiten?: MarkierungBearbeitenBasis & {
    /** Bisherige Eingabe. Die Speicherung löst den neuen Text erneut auf. */
    verweistext: string;
    vorher: { verweisinhalt: VerweisInhalt; elementstand?: Elementstand };
  };
}

/** Anlage oder Bearbeitung eines Kommentars. */
export interface KommentarAnfrage extends MarkierungsAnfrageKontext {
  bearbeiten?: MarkierungBearbeitenBasis & {
    kommentarText: string;
    vorher: { kommentarText: string; elementstand?: Elementstand };
  };
}

/** Startdaten für ein natives Desktop-Hilfsfenster. `openerLabel` adressiert
 *  die bestätigte Historienübernahme im aufrufenden Fenster. */
export type KommentarKontext = KommentarAnfrage & { openerLabel: string };
export type VerweismarkierungKontext = VerweismarkierungAnfrage & {
  openerLabel: string;
  /** Das Konfliktfenster empfängt Hinweise, führt aber keine Markierungshistorie. */
  ausKonfliktfenster?: true;
};
