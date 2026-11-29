// importDateiAuswahl.ts
// Dateiauswahl für den Datei-Import; lädt den Datei-Import erst beim Aufruf nach.

/** Vertrag aus Aufrufersicht: datei-import.index.ts. */
export async function waehleImportDateien(): Promise<string[] | null> {
  const dateiImport = await import('@/lib/import-export/datei-import/gesetzDateiImport');
  return dateiImport.oeffneImportDateiDialog();
}
