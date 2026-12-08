// Bindet die Fortschrittsanzeige an einen Menüauftrag und die Sichtbarkeit seiner Zeile.
import { bannerSchliessen, leseBannerStand, zeigeBanner } from '@/lib/banner/banner.index';

export function erzeugeMenuefortschritt(gesetzesname: string) {
  let bannerId: string | undefined;
  let manuellGeschlossen = false;

  function schliessen() {
    if (!bannerId) return;
    if (leseBannerStand().some((banner) => banner.id === bannerId)) bannerSchliessen(bannerId);
    else manuellGeschlossen = true;
    bannerId = undefined;
  }

  return {
    synchronisieren(ansichtSichtbar: boolean) {
      if (ansichtSichtbar) schliessen();
      else if (!bannerId && !manuellGeschlossen)
        bannerId = zeigeBanner({
          art: 'vorgangsfortschritt',
          text: `${gesetzesname} wird auf Aktualisierungen geprüft …`,
        });
    },
    schliessen,
  };
}
