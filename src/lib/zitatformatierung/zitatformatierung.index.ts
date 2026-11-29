// zitatformatierung.index.ts
//
// Zugang zur reinen Formatierung von Zitaten und Fundstellen aus Textpfaden.

/** Optionen für Abkürzungen, Abkürzungspunkte und römische Absatzzahlen. */
export type { ZitatEinstellungenWerte } from './zitatFormatierung';
/** Formatiert Normbezeichnung, Textpfad und Kurztitel als vollständiges Zitat. */
export { formatiereZitat } from './zitatFormatierung';
/** Formatiert die Fundstelle aus dem Textpfad. Ohne untergeordnete Stelle bleibt sie leer. */
export { formatiereFundstelle } from './zitatFormatierung';
