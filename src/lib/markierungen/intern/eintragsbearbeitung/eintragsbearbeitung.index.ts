// Speichert Kommentare und Verweismarkierungen und liefert bei einer Änderung die Historienaktion.
export { bearbeiteKommentar, type KommentarBefund } from './kommentarBearbeiten';
export { speichereVerweismarkierungsEintrag } from './verweismarkierungBearbeiten';
export type { VerweismarkierungBefund } from './verweismarkierungAktionen.persistieren';
export type { VerweistextFehler } from './verweismarkierungAktionen.zielaufloesung';
