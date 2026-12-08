// Mobiler Vollbildrahmen für die gemeinsame Gesetzesinformation.
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { Gesetzesinformation } from '@/components/gesetze/gesetzesinformation/gesetzesinformation.index';
import { MobileInformationsoverlay } from './MobileInformationsoverlay';

export function MobileGesetzesinformation({ gesetz }: { gesetz: GesetzDarstellung }) {
  return (
    <MobileInformationsoverlay titel="Gesetzesinformation">
      <Gesetzesinformation gesetz={gesetz} umbrechbar />
    </MobileInformationsoverlay>
  );
}
