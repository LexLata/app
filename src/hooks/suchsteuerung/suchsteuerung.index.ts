// suchsteuerung.index.ts
// Gemeinsamer Suchzustand einer Suchsitzung auf Desktop und Mobile (ohne UI und Navigation).

/**
 * Suchsitzung eines Fensters: Suchmodus, gewünschter Suchbereich, Suchtext, Vorbelegung und
 * Auftragskennung. `aufrufen(ziel, { umschalten, gesperrt })` beginnt eine leere Sitzung oder
 * wechselt Modus/Bereich unter Erhalt des Suchtexts; zulässige Wechsel, Vorbelegung, Ende und
 * Bereichsnormalisierung vergeben eine neue Auftragskennung, sodass verzögerte Ergebnis- und
 * Zielöffnungsaufträge über `istAuftragGueltig` als entwertet erkennbar sind. Gesperrte Wechsel
 * ändern nichts. Ohne aktives Gesetz (Eingabe `gesetzAktiv`, aus der Navigation abgeleitet)
 * gilt ausschließlich „alle Gesetze“; ein ungültiger Bereich wird dauerhaft normalisiert.
 * Liefert das Ergebnis eines Aufrufs (null = Sitzung beendet). Keine weiteren Nebenwirkungen.
 */
export { useSuchzustand } from './useSuchzustand';
/**
 * Entwertet laufende Zielöffnungen der Einbettung beim Wechsel der Auftragskennung und beim Ende
 * der Suchsitzung (einziger Entwertungsweg für Moduswechsel auf Desktop und Mobile); der Beginn
 * einer Sitzung löst nichts aus.
 */
export { useAuftragsentwertung } from './useAuftragsentwertung';
/**
 * Wirksames Suchziel einer Sitzung (Suchmodus mit tatsächlichem Suchbereich); liefert für
 * gleiche Ziele dasselbe Objekt.
 */
export { wirksamesSuchziel } from './suchzustand';
export type { Suchbereich, Suchsitzung, Suchziel } from './suchzustand';
/**
 * Gemeinsame Kürzelregel für Desktop und Mobile: Wirkung eines Suchziels in einer bestehenden
 * Suchsitzung – `wechseln` bei anderem Ziel, `schliessen` beim wirksamen Ziel mit `umschalten`,
 * sonst `keine`. `useSuchzustand().aufrufen` wendet sie selbst an; Adapter, die das Schließen
 * selbst ausführen (mobiler Overlay-Stapel), fragen sie direkt ab.
 */
export { suchkuerzelWirkung } from './suchzustand';
/** Suchkürzel: Katalog-IDs `oeffnen`, `volltext-suche`, `volltext-alle` und ihr Suchziel. */
export { suchzielFuerKuerzel } from './suchkuerzel';
/**
 * Markierung einer Ergebnisliste: an der Zeilenkennung festgehalten; ohne eigene Wahl, nach
 * Wegfall der Zeile oder nach Neubeginn (Suchtext, Suchbereich) gilt die Vorauswahl (erste Zeile).
 * Liefert markierten Index (-1: keiner), `markiere(index)` und `verschiebe(richtung)`.
 */
export { useZeilenmarkierung } from './useZeilenmarkierung';
