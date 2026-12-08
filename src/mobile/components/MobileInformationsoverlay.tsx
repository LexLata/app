// Vollbildrahmen für mobile Informationsansichten mit einem gemeinsamen Scrollbereich.
import { useCallback, type ReactElement } from 'react';
import {
  Datenschutzhinweis,
  TastenkuerzelUebersicht,
  UeberLexLata,
} from '@/components/hilfe/hilfe.index';
import { plattformFallsBekannt } from '@/lib/plattform/tauriHelpers';
import { mobileTastenkuerzel } from '@/mobile/tastenkuerzel/mobileTastenkuerzel';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { overlayAussenPadding } from '@/lib/stil/paddingRollen';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import { useOverlayEbene } from '@/mobile/overlay/stapel/overlayEbene';

export function MobileInformationsoverlay({
  titel,
  children,
}: {
  titel: string;
  children: ReactElement;
}) {
  const uiFaktor = useUiSkalierungsFaktor();
  const aussenPadding = overlayAussenPadding(uiFaktor, 'mobile');
  return (
    <MobileOverlayRahmen titel={titel}>
      <div
        className="mobile-informationsinhalt"
        style={{
          padding: aussenPadding,
          paddingBottom: `calc(${aussenPadding}px + env(safe-area-inset-bottom, 0px))`,
        }}
      >
        {children}
      </div>
    </MobileOverlayRahmen>
  );
}

function MobilerUeberLexLataInhalt() {
  const { ebene } = useOverlayEbene();
  const id = ebene?.id;
  const istEbeneOffen = ebene?.steuerung.istOffen;
  const istOffen = useCallback(
    () => id !== undefined && istEbeneOffen?.(id) === true,
    [id, istEbeneOffen],
  );
  return <UeberLexLata titelImRahmen istOffen={istOffen} />;
}

export function MobileHilfeOverlay({ art }: { art: 'datenschutz' | 'tastenkuerzel' | 'ueber' }) {
  switch (art) {
    case 'datenschutz':
      return (
        <MobileInformationsoverlay titel="Datenschutz">
          <Datenschutzhinweis />
        </MobileInformationsoverlay>
      );
    case 'tastenkuerzel':
      return (
        <MobileInformationsoverlay titel="Tastenkürzel">
          <TastenkuerzelUebersicht
            macModifikator={plattformFallsBekannt() === 'ios'}
            mobileFreigabe={mobileTastenkuerzel()}
          />
        </MobileInformationsoverlay>
      );
    case 'ueber':
      return (
        <MobileInformationsoverlay titel="Über LexLata">
          <MobilerUeberLexLataInhalt />
        </MobileInformationsoverlay>
      );
  }
}
