// text-darstellung.index.ts
// Lokaler Rahmen und gemeinsame Messverträge; Canvas und Caches bleiben intern.
export { TextDarstellungsRahmen } from './textDarstellung';
export {
  useTextDarstellungsModell,
  useTextMessung,
  useSatzNummerStil,
} from './textDarstellung.modell';
export type { TextDarstellungsModell } from './textDarstellung.modell';
export type { Schriftstil, TextMessung, Trennsprache } from './textMessung';

/** Schützt vollständigen Blatttext und ruft den Renderer je Ausschnitt in seiner
 * Umbruchgruppe auf. Bereiche und Segmentgrenzen sind UTF-16-Positionen im
 * ursprünglichen Blatt. Der Index ist innerhalb der Gruppe als React-Key nutzbar. */
export { GeschuetzterBlattinhalt } from './geschuetzterBlattinhalt';

/** Schützt ein vollständiges Zitat vor jeder Aufteilung. */
export { geschuetzterVerweistext, teileDarstellungstext } from './darstellungstext';
export type {
  GeschuetzterDarstellungstext,
  GeschuetztesDarstellungssegment,
} from './darstellungstext';

/** Hält geschützte Wortgruppen zusammen und übergibt ihren UTF-16-Start im Volltext. */
export { mitUmbruchschutz } from './umbruchschutz';

/** Gibt geschützten Text mit fester Leerzeichenbreite aus, mit eigener Gruppenbildung
 * oder als Leerzeichenboxen innerhalb einer bereits gebildeten Gruppe. */
export {
  mitFixierterLeerzeichenbreite,
  mitLeerzeichenboxen,
} from './mitFixierterLeerzeichenbreite';
