// Reine Auflösung von Grundbestandstiteln zu Abrufkennungen anhand eines Bundes-Importindex.
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';

/** Kleingeschriebene Abrufkennung als einzelnes Pfadsegment (zulässige Prozentkodierungen). */
export const istGueltigeBundAbrufkennung = (kennung: string) =>
  /^(?:[a-z0-9_-]|%[0-9a-f]{2})+$/.test(kennung);

/** Löst einen Grundbestandstitel über normalisierte Kurztitel im Bundes-Importindex auf.
 * `abrufkennung` nur bei genau einer gültigen Kennung; `kennungen` sind alle Treffer. */
export function loeseBundAbrufkennungAuf(
  angebote: readonly { kurztitel: string; abrufkennung: string }[],
  kurztitel: string,
) {
  const schluessel = kurztitelVergleichsform(kurztitel);
  const kennungen = [
    ...new Set(
      angebote
        .filter((angebot) => kurztitelVergleichsform(angebot.kurztitel) === schluessel)
        .map(({ abrufkennung }) => abrufkennung.toLowerCase()),
    ),
  ];
  const [einzige] = kennungen;
  return {
    kennungen,
    abrufkennung:
      einzige && kennungen.length === 1 && istGueltigeBundAbrufkennung(einzige)
        ? einzige
        : undefined,
  };
}
