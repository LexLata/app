// Löst Verweisziele auf und prüft und speichert die Verweismarkierung.
import {
  findeMarkierungsAusgangselement,
  ladeGesetzeMitGepruefterAusgangsquelle,
} from '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { ersetzeUnzulaessigeXmlZeichen } from '@/lib/utils/xmlVerarbeitung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { VerweismarkierungEingabe } from './bearbeitungseingaben';
import type { VerweisInhalt } from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';
import {
  loeseAmbiguitaeten,
  loeseVerweiszieleAuf,
  loeseZielgesetzAuf,
} from './verweismarkierungAktionen.zitatAufloesung';
import {
  baueTextbezugUndElementstand,
  persistiereBearbeiten,
  persistiereNeuenVerweis,
  type PersistierenErgebnis,
} from './verweismarkierungAktionen.persistieren';

function uebernehmeGespeicherteZiele(
  kontext: VerweismarkierungEingabe,
  text: string,
  gewaehlt: Map<string, Gesetzesreferenz>,
): void {
  if (text === kontext.bearbeiten?.zitatText.trim()) {
    for (const ziel of kontext.bearbeiten.vorher.verweisinhalt.verweisziele) {
      if (!gewaehlt.has(String(ziel.verweistextZeichenbereich[0]))) {
        gewaehlt.set(String(ziel.verweistextZeichenbereich[0]), ziel.gesetz ?? kontext.gesetz);
      }
    }
  }
}

/** Löst Verweisziele auf und speichert die Verweismarkierung nach Prüfung des aktuellen Bestands. */
export async function speichereVerweismarkierungsEintrag(
  kontext: VerweismarkierungEingabe,
  ladeGesetz: GesetzLader,
  zitatText: string,
  textbezug: boolean,
  ohneElementstand: boolean,
  fehlgeschlageneImports: ReadonlyMap<string, string | undefined>,
  gewaehlt = new Map<string, Gesetzesreferenz>(),
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<PersistierenErgebnis> {
  const alle = await ladeGesetzeMitGepruefterAusgangsquelle(
    kontext.gesetz,
    ladeGesetz,
    meldungEmpfangen,
  );
  const { verweisZuXmlId, vollstaendigeBezeichnung } = await import('@/lib/domain/norm/norm.index');
  const { berechneElementstand, gesetzNormen } =
    await import('@/lib/domain/gesetz/darstellung/gesetzDarstellungAuswertung');
  const { parseZitat, analysiereZitatZiele } =
    await import('@/lib/markierungen/intern/zitat/zitat.index');
  const { pruefeZusatzangabe, pruefeZusatzangabeMitKette } =
    await import('@/lib/domain/norm/norm.index');

  const text = ersetzeUnzulaessigeXmlZeichen(zitatText).trim();
  const { ladeGesetzeskandidaten } =
    await import('@/lib/import/gesetzesimport/gesetzesimport.index');
  const kandidaten = await ladeGesetzeskandidaten(meldungEmpfangen, kontext.gesetz);
  const vorlaeufig = analysiereZitatZiele(text, kandidaten);
  uebernehmeGespeicherteZiele(kontext, text, gewaehlt);
  const auswahl = { kandidaten, gewaehlt };
  // Vorläufige Kandidaten können andere Gesetzesangaben als der endgültige
  // Parse enthalten. Ihre Profilabfrage darf keine bindende Auswahl hinterlegen.
  const profilAuswahl = { kandidaten, gewaehlt: new Map(gewaehlt) };
  // Nur tatsächlich im Zitat bestimmte Zielreferenzen benötigen ihren Text.
  // Der profilfreie Vorlauf kennt auch Canon-Ziele vor der endgültigen Grammatik.
  const geladen = new Set(alle.map((gesetz) => gesetzesreferenzSchluessel(gesetz)));
  for (const zitat of vorlaeufig) {
    const ziel = loeseZielgesetzAuf(zitat, alle, kontext.gesetz, profilAuswahl).referenz;
    if (!ziel || geladen.has(gesetzesreferenzSchluessel(ziel))) continue;
    geladen.add(gesetzesreferenzSchluessel(ziel));
    const ergebnis = await ladeGesetz(ziel, meldungEmpfangen);
    if (ergebnis.status === 'geladen') alle.push(ergebnis.gesetz);
  }
  const verweiszieleFns = {
    verweisZuXmlId,
    gesetzNormen,
    vollstaendigeBezeichnung,
    berechneElementstand,
  };
  // Bei einem bekannten, noch nicht geladenen Canon-Ziel fehlt auch das
  // Profil. Zunächst den Gesetzesfehler melden, damit nach dem Import mit
  // bekanntem Profil erneut geparst wird; keine vorläufigen Ziele speichern.
  const fehlendeCanonZiele = vorlaeufig.filter((zitat) => {
    if (zitat.gesetzRoh === undefined || zitat.praefix?.[0] !== 'Can.') return false;
    const ziel = loeseZielgesetzAuf(zitat, alle, kontext.gesetz, profilAuswahl);
    return ziel.referenz !== undefined && ziel.gefunden === undefined;
  });
  const { zitate: roh, ambiguitaeten } = parseZitat(
    text,
    (zitat) => loeseZielgesetzAuf(zitat, alle, kontext.gesetz, profilAuswahl).gefunden?.normpraefix,
    kandidaten,
  );

  if (roh.length === 0) {
    return {
      art: 'fehler' as const,
      fehler: [{ art: 'sonst' as const, text: 'Es konnte keine Norm erkannt werden.' }],
    };
  }

  const zitate = loeseAmbiguitaeten(
    roh,
    ambiguitaeten,
    alle,
    kontext.gesetz,
    {
      verweisZuXmlId,
      gesetzNormen,
      pruefeZusatzangabe,
      pruefeZusatzangabeMitKette,
    },
    auswahl,
  );

  const { fehlerListe: fehlendeCanonFehler } = loeseVerweiszieleAuf(
    ohneElementstand ? [] : fehlendeCanonZiele,
    alle,
    kontext.gesetz,
    false,
    fehlgeschlageneImports,
    verweiszieleFns,
    profilAuswahl,
  );
  // Innerhalb eines noch unbekannten Canon-Profils ist die endgültige
  // Grammatik nicht bestimmbar. Dort den Gesetzesfehler statt Fehlern aus
  // einzelnen Fragmenten melden; alle übrigen Zitate weiterhin prüfen.
  const zitateFuerAufloesung = ohneElementstand
    ? zitate
    : zitate.filter(
        (zitat) =>
          !fehlendeCanonZiele.some(
            (fehlend) => zitat.textStart >= fehlend.textStart && zitat.textStart < fehlend.textEnde,
          ),
      );
  const { fehlerListe, verweisziele } = loeseVerweiszieleAuf(
    zitateFuerAufloesung,
    alle,
    kontext.gesetz,
    ohneElementstand,
    fehlgeschlageneImports,
    verweiszieleFns,
    auswahl,
  );

  const fehler = [
    ...fehlendeCanonFehler,
    ...fehlerListe.filter(
      (f) =>
        f.art !== 'gesetz' ||
        !fehlendeCanonFehler.some((canon) =>
          canon.gesetz && f.gesetz ? istGleichesGesetz(canon.gesetz, f.gesetz) : false,
        ),
    ),
  ];
  if (fehler.length > 0) {
    return { art: 'fehler' as const, fehler };
  }

  const verweisinhalt: VerweisInhalt = { verweistext: text, verweisziele: verweisziele };

  // Eine Zielauswahl kann auf Nutzerinteraktion warten. Vor der Ableitung
  // der Ausgangsdaten deshalb erneut laden; niemals den Formularkontext nutzen.
  const { findeElementZuBezeichnung, ausgangsstelleNichtEindeutigMeldung } =
    await import('@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index');
  const { aktuellerTextAnPfad } = await import('@/lib/domain/textpfad/textpfad.index');

  const aktuellerBestand = await ladeGesetzeMitGepruefterAusgangsquelle(
    kontext.gesetz,
    ladeGesetz,
    meldungEmpfangen,
  );
  if (!kontext.bearbeiten && !findeMarkierungsAusgangselement(kontext, aktuellerBestand)) {
    return {
      art: 'fehler',
      fehler: [{ art: 'sonst', text: ausgangsstelleNichtEindeutigMeldung }],
      ablehnungsgrund: 'ausgangsstelle-nicht-eindeutig',
    };
  }

  const { neuerTextbezug, elementstand } = baueTextbezugUndElementstand(
    kontext,
    textbezug,
    aktuellerBestand,
    { findeElementZuBezeichnung, aktuellerTextAnPfad, berechneElementstand },
  );

  let ergebnis: PersistierenErgebnis;
  if (kontext.bearbeiten) {
    const { aktualisiereZielnorm } =
      await import('@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index');
    ergebnis = await persistiereBearbeiten(
      { ...kontext, bearbeiten: kontext.bearbeiten },
      verweisinhalt,
      neuerTextbezug,
      elementstand,
      aktualisiereZielnorm,
      meldungEmpfangen,
    );
  } else {
    const { hinzufuegenMarkierung } = await import('@/lib/markierungen/eintrag/eintrag.index');
    ergebnis = await persistiereNeuenVerweis(
      kontext,
      verweisinhalt,
      neuerTextbezug,
      elementstand,
      hinzufuegenMarkierung,
      meldungEmpfangen,
    );
  }

  return ergebnis;
}
