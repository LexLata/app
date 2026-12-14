// Optionale mitgelieferte Titel ergänzen ein gültiges Gesetz ohne zweiten Gesetzesdateizugriff.
import {
  erzeugeAktionsMeldungsWeiterleitung,
  type AktionsMeldungEmpfaenger,
} from '@/lib/domain/app/aktionsMeldung';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  ergaenzeMitgelieferteNichtamtlicheTitel,
  synchronisiereEinNichtamtlicheTitel,
} from '@/lib/persistenz/gesetz/gesetz.index';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import { leseBannerStand, zeigeBanner } from '@/lib/banner/banner.index';
function titelabgleichFehlertext(gesetz: Gesetzesreferenz) {
  return `Die nichtamtlichen Titel für „${gesetz.kurztitel}“ konnten nicht abgeglichen werden. Das Gesetz bleibt ohne diese Ergänzungen nutzbar.`;
}
function meldeGlobalenTitelabgleichFehler(gesetz: Gesetzesreferenz) {
  const text = titelabgleichFehlertext(gesetz);
  const lesefehler = `Die Titeldatei für „${gesetz.kurztitel}“ konnte nicht gelesen werden. Ihre Titel werden derzeit nicht angezeigt.`;
  if (!leseBannerStand().some((b) => b.text === text || b.text === lesefehler))
    zeigeBanner({ art: 'systemfehler', typ: 'fehler', text });
}
/** Titelabgleich beim Start: optionale Titelkopie für ein installiertes Gesetz, ohne es zu laden. */
export async function gleicheTitelBeimStartAb(gesetz: Gesetzesreferenz): Promise<boolean> {
  try {
    return await synchronisiereEinNichtamtlicheTitel(gesetz);
  } catch {
    meldeGlobalenTitelabgleichFehler(gesetz);
    return false;
  }
}
export async function gleicheGesetzTitelAb(
  gesetz: GesetzDarstellung,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  hatLokaleEmpfaenger = () => !!meldungEmpfangen,
) {
  let gemeldet = false;
  const empfangen = erzeugeAktionsMeldungsWeiterleitung(meldungEmpfangen, (meldung) => {
    gemeldet = true;
    meldePersistenzBefund(meldung, meldungEmpfangen);
  });
  try {
    await ergaenzeMitgelieferteNichtamtlicheTitel(gesetz, empfangen);
  } catch {
    const text = titelabgleichFehlertext(gesetz);
    if (meldungEmpfangen && hatLokaleEmpfaenger()) {
      if (!gemeldet)
        meldePersistenzBefund(
          {
            typ: 'fehler',
            art: 'fehler',
            anlass: 'synchronisation',
            aenderungsstand: 'keine',
            text,
          },
          meldungEmpfangen,
        );
      return;
    }
    meldeGlobalenTitelabgleichFehler(gesetz);
  }
}
