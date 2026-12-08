// Bereitet Markierungsanfragen aus der Gesetzesansicht und aus bestehenden Einträgen vor.

/** Neuanlage aus gesicherter fachlicher Auswahl. Pauschale Anlage erfordert bewusst
 *  fehlende Auswahl (undefined) und eine aktive Element-ID. Eine fehlerhafte oder
 *  nicht mehr zuordenbare Auswahl bricht die Anfrage ab.
 *  `istAktuell` entwertet die Anfrage, wenn sich während der Prüfung ihr Kontext ändert.
 *  Ablehnungen können Bedienhinweise melden und liefern null. */
export { bereiteNeueMarkierungsAnfrageVor } from './anfrageVorbereiten';

/** Bearbeitung mit Originalbezug und Originalwerten; lädt die Anzeigenbezeichnung
 *  soweit verfügbar. Fehlt der erforderliche Eintragsinhalt, folgt null. */
export { bereiteKommentarBearbeitungVor, bereiteVerweisBearbeitungVor } from './anfrageVorbereiten';
