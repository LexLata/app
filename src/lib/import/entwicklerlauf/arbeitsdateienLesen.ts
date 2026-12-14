// arbeitsdateienLesen.ts
// Lesender Zugriff auf vorhandenes GesetzesXML im Repository.
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';

export async function leseArbeitsGesetzesXML(kurztitel: string): Promise<string> {
  const xml = await rufeBefehl('entwicklerlauf_arbeitsdatei_lesen', {
    art: 'gesetzesxml',
    kurztitel,
  });
  if (xml === null) throw new Error(`${kurztitel}: GesetzesXML fehlt beim Lesen.`);
  return xml;
}
