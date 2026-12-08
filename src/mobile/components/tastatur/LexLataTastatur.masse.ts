// LexLataTastatur.masse.ts
//
// Eigenständiges responsives Maßsystem der LexLata-Tastatur. Sämtliche
// gestalterischen Rohwerte (Tastenhöhe, Schriftgrößen, Radien, Abstände,
// Bubble, Alternativpopup, Shift-Icon, Container-Ränder) stehen hier; die
// Tastenkomponenten (Taste, ModusUmschaltTaste) und der Container lesen
// ausschließlich die daraus berechneten Maße.
//
// Bewusst unabhängig von der allgemeinen UI-Größe (kein
// useUiSkalierungsFaktor, keine Stilrollen): Maßgeblich ist allein die
// tatsächlich verfügbare Tastaturbreite. Bis zur Referenzbreite gelten die
// Ausgangswerte unverändert; darunter werden alle Maße mit einem
// gemeinsamen, nach unten begrenzten Faktor verkleinert. Breitere
// Viewports (Tablets) vergrößern nichts – Werte oberhalb der Ausgangsgrößen
// nur nach konkreter Geräteentscheidung.
//
// Nicht hier: Zeit-, Pointer- und Wiederholungswerte sowie die
// Tastenbelegung (LexLataTastatur.layout.ts), Theme-Farben (gemeinsam mit
// der App), die Safe Area (einmal im Container) und gemessene Geometrie
// (tatsächliche Tastenbreite für das Alternativpopup).

/** Ausgangsoptik in CSS-px bei Referenzbreite und darüber. */
const ROH = {
  tastenHoehe: 42,
  tastenRadius: 6,
  zeichenGroesse: 20,
  funktionsBeschriftung: 15,
  tastenAbstand: 6,
  reihenAbstand: 12,
  // Etwas größerer Zwischenraum zwischen ⇧/y bzw. m/⌫.
  randTastenAbstand: 14,
  shiftIcon: 19,
  bubbleMinBreite: 46,
  bubbleHoehe: 56,
  bubbleRadius: 10,
  bubbleZeichen: 30,
  alternativenAbstand: 6,
  alternativenRadius: 8,
  alternativeHoehe: 40,
  containerRandOben: 8,
  containerRandSeitlich: 6,
};

/** Untere Freifläche über der Safe Area (Abstand zur Gestenleiste); nicht
 *  verkleinert, da sie keine Tastengeometrie ist. */
const UNTERE_FREIFLAECHE = 40;

/** Breite, ab der die Ausgangsoptik vollständig gilt (übliches Smartphone). */
const REFERENZBREITE = 375;

/** Untergrenze der Verkleinerung, damit Tasten bedienbar und Beschriftungen
 *  lesbar bleiben. Unterhalb davon verteilen die Flex-Tasten nur noch den
 *  Restplatz (keine horizontale Überbreite). */
const MINDESTFAKTOR = 0.7;

export type TastaturMasse = { [K in keyof typeof ROH]: number } & {
  untereFreiflaeche: number;
};

/** Reine Berechnung aller Tastaturmaße aus der verfügbaren Breite. Jedes
 *  Maß wird genau einmal aus seinem Rohwert abgeleitet und einmal gerundet
 *  (keine Ableitung von gerundeten Zwischenmaßen). Ohne gültige Breite gilt die Ausgangsoptik. */
export function berechneTastaturMasse(verfuegbareBreite: number | undefined): TastaturMasse {
  const faktor =
    verfuegbareBreite && verfuegbareBreite > 0
      ? Math.min(1, Math.max(MINDESTFAKTOR, verfuegbareBreite / REFERENZBREITE))
      : 1;
  // Einmalige Rundung auf 0,01 px, nur gegen Gleitkommareste.
  const skaliert = (roh: number) => Math.round(roh * faktor * 100) / 100;
  return {
    tastenHoehe: skaliert(ROH.tastenHoehe),
    tastenRadius: skaliert(ROH.tastenRadius),
    zeichenGroesse: skaliert(ROH.zeichenGroesse),
    funktionsBeschriftung: skaliert(ROH.funktionsBeschriftung),
    tastenAbstand: skaliert(ROH.tastenAbstand),
    reihenAbstand: skaliert(ROH.reihenAbstand),
    randTastenAbstand: skaliert(ROH.randTastenAbstand),
    shiftIcon: skaliert(ROH.shiftIcon),
    bubbleMinBreite: skaliert(ROH.bubbleMinBreite),
    bubbleHoehe: skaliert(ROH.bubbleHoehe),
    bubbleRadius: skaliert(ROH.bubbleRadius),
    bubbleZeichen: skaliert(ROH.bubbleZeichen),
    alternativenAbstand: skaliert(ROH.alternativenAbstand),
    alternativenRadius: skaliert(ROH.alternativenRadius),
    alternativeHoehe: skaliert(ROH.alternativeHoehe),
    containerRandOben: skaliert(ROH.containerRandOben),
    containerRandSeitlich: skaliert(ROH.containerRandSeitlich),
    untereFreiflaeche: UNTERE_FREIFLAECHE,
  };
}

/** Gemeinsamer Grundstil normaler Tasten und der Modusumschaltung. */
export function tastenGrundstil(masse: TastaturMasse, gedrueckt: boolean, breiteFaktor: number) {
  return {
    flex: breiteFaktor,
    minWidth: 0,
    height: masse.tastenHoehe,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: gedrueckt ? 'var(--tastatur-hintergrund-bg)' : 'var(--tastatur-taste-bg)',
    borderRadius: masse.tastenRadius,
    color: 'var(--text-primaer)',
    fontFamily: 'var(--schrift)',
    padding: 0,
  };
}
