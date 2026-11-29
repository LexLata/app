// nachbereitungBeiImport.ts
// Deutet den gespeicherten Wert für die Nachbereitung beim Import.

export type NachbereitungBeiImport = 'aus' | 'verweise' | 'saetze' | 'saetze-und-verweise';

export function parseNachbereitungBeiImport(roh: string | null): NachbereitungBeiImport {
  return roh === 'verweise' || roh === 'saetze' || roh === 'saetze-und-verweise' ? roh : 'aus';
}
