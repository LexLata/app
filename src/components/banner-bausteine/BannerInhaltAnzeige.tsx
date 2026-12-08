// BannerInhaltAnzeige.tsx
// Gemeinsame geschützte Ausgabe von Meldung, Gliederung und Aktion.
import type { CSSProperties, ReactElement } from 'react';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import type { Banner } from '@/lib/banner/banner.index';
import { MeldungsgliederungAnzeige } from './MeldungsgliederungAnzeige';

export function BannerInhaltAnzeige({
  banner,
  textStil,
  ladeindikator,
  aktionsAbstand,
  aktionsknopfStil,
}: {
  banner: Banner;
  textStil?: CSSProperties;
  ladeindikator?: ReactElement;
  aktionsAbstand?: number;
  aktionsknopfStil: CSSProperties;
}) {
  return (
    <>
      <div style={textStil}>
        {ladeindikator}
        {banner.gliederung ? (
          <MeldungsgliederungAnzeige gliederung={banner.gliederung} />
        ) : (
          <TextAnzeige text={banner.text} />
        )}
      </div>
      {banner.aktion ? (
        <Bedienknopf
          onClick={banner.aktion.onClick}
          disabled={banner.laedt}
          stil={{ ...aktionsknopfStil, marginTop: aktionsAbstand }}
        >
          <TextAnzeige text={banner.aktion.label} />
        </Bedienknopf>
      ) : null}
    </>
  );
}
