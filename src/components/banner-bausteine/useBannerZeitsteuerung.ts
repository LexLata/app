// Schließt befristete Banner mit der Restzeit aus der fensterlokalen Ablage.
import { useEffect } from 'react';
import {
  bannerDauerMs,
  bannerSchliessen,
  leseBannerStand,
  stelleBannerZeitEin,
  type Banner,
} from '@/lib/banner/banner.index';

export function useBannerZeitsteuerung(banner: Banner, pausiert: boolean) {
  useEffect(() => {
    const dauer = bannerDauerMs(banner);
    if (dauer === undefined) return;
    const restzeit = stelleBannerZeitEin(banner, pausiert);
    if (pausiert || restzeit === undefined) return;
    const ablauf = setTimeout(() => {
      // Eine inzwischen wiederholte oder mit einer Aktion versehene Meldung
      // darf ein alter Timer auch vor der nächsten React-Aktualisierung nicht schließen.
      const aktuell = leseBannerStand().find(({ id }) => id === banner.id);
      if (aktuell?.zeitNeustarts === banner.zeitNeustarts && bannerDauerMs(aktuell) === dauer) {
        bannerSchliessen(banner.id);
      }
    }, restzeit);
    return () => clearTimeout(ablauf);
  }, [banner, pausiert]);
}
