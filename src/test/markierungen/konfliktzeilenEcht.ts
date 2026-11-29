// Echte Zeilenauffächerung für Tests, die das Interface markierungskonflikte.index mocken.
import { vi } from 'vitest';

export async function konfliktzeilenEcht() {
  const echt = await vi.importActual<
    typeof import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index')
  >('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index');
  return {
    konfliktzeilenVonEintrag: echt.konfliktzeilenVonEintrag,
    vergleicheKonfliktzeilen: echt.vergleicheKonfliktzeilen,
  };
}
