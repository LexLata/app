// euFassung.ts
// Deutet den gespeicherten Wert der EU-Import-/Suchpräferenz.
import { STANDARD_EU_FASSUNG, type EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
export function parseEuFassung(roh: string | null): EuFassung {
  return roh === 'original' || roh === 'konsolidiert' ? roh : STANDARD_EU_FASSUNG;
}
