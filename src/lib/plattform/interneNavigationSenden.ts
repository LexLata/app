// interneNavigationSenden.ts
// Übergibt einen internen Navigationsauftrag an den nativen Empfänger; das
// Hauptfenster übernimmt ihn über useInterneNavigation.
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import type { InternerNavigationsauftrag } from '@/lib/domain/app/interneNavigation';

export async function oeffneInternesZiel(auftrag: InternerNavigationsauftrag): Promise<void> {
  await rufeBefehl('interne_navigation_senden', { auftrag });
}
