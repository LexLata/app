// MobileOverlayHost.tsx
//
// Zentraler mobiler Host des Overlay-Stapels. Jede Ebene bleibt eingehängt,
// solange sie im Stapel liegt; nur die oberste ist bedienbar und fokussierbar
// (inert für alle übrigen, auch für gerade ausgeblendete Ebenen).
// data-overlay-aktiv markiert wie am Desktop, dass
// ein Overlay offen ist (z. B. für die Pfeilbedienung der Gesetzestextansicht).
// Banner liegen außerhalb dieses Hosts darüber (MobileBannerHost).

import type { ReactElement } from 'react';
import { EbenenKontext } from './stapel/overlayEbene';
import type { OverlayEbene, OverlaySteuerung } from './stapel/useOverlaySteuerung';

/** Stapelbasis oberhalb der Hauptansicht; Banner liegen darüber. */
const OVERLAY_Z_BASIS = 1000;

interface OverlayHostProps<A extends string> {
  steuerung: OverlaySteuerung<A>;
  rendereInhalt: (ebene: OverlayEbene<A>) => ReactElement;
}

export function MobileOverlayHost<A extends string>({
  steuerung,
  rendereInhalt,
}: OverlayHostProps<A>) {
  const { stapel, anzeige } = steuerung;
  const obersteId = stapel.at(-1)?.id;
  return anzeige.map((ebene, index) => {
    const aktiv = ebene.id === obersteId;
    const inhalt: ReactElement = rendereInhalt(ebene);
    return (
      <div
        key={ebene.id}
        inert={!aktiv}
        data-overlay-aktiv={ebene.schliessend ? undefined : 'true'}
        data-overlay-schliessend={ebene.schliessend ? 'true' : undefined}
        data-overlay-art={ebene.art}
        data-overlay-id={ebene.id}
        style={{ position: 'fixed', inset: 0, zIndex: OVERLAY_Z_BASIS + index }}
      >
        <EbenenKontext.Provider
          value={{
            aktiv,
            ebene: { ...ebene, steuerung },
          }}
        >
          {inhalt}
        </EbenenKontext.Provider>
      </div>
    );
  });
}
