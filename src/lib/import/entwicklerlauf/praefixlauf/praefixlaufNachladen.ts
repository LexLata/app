// praefixlaufNachladen.ts
// Lädt die Aktion `praefixstrukturen` und ihren Tauri-Adapter beim Aufruf.

export async function fuehrePraefixstrukturenAus(
  ...args: Parameters<typeof import('./praefixAuswertung').ermittleGeplantePraefixstrukturen>
) {
  const { ermittleGeplantePraefixstrukturen } = await import('./praefixAuswertung');
  return ermittleGeplantePraefixstrukturen(...args);
}

export async function erzeugeTauriPraefixstrukturenUmgebung() {
  const { erzeugePraefixstrukturenEntwickleradapter } = await import('./praefixAuswertungUmgebung');
  return erzeugePraefixstrukturenEntwickleradapter();
}
