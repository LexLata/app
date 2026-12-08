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
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { ersetzeUnzulaessigeXmlZeichen } from '@/lib/utils/xmlVerarbeitung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { VerweismarkierungEingabe } from './bearbeitungseingaben';
import type { VerweisInhalt } from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';
import {
  loeseAmbiguitaeten,
  loeseVerweiszieleAuf,
  loeseZielgesetzAuf,
} from './verweismarkierungAktionen.zielaufloesung';
import {
  baueTextbezugUndElementstand,
  persistiereBearbeiten,
  persistiereNeuenVerweis,
  type PersistierenErgebnis,
} from './verweismarkierungAktionen.persistieren';

/** Löst Verweisziele auf und speichert die Verweismarkierung nach Prüfung des aktuellen Bestands. */
export async function speichereVerweismarkierungsEintrag(
  kontext: VerweismarkierungEingabe,
  ladeGesetz: GesetzLader,
  verweistext: string,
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
  const {
    analysiereVerweistext,
    analysiereVerweistextZielgesetze,
    bereiteMitgelieferteGesetzesbezeichnungenVor,
  } = await import('@/lib/domain/verweiserkennung/verweiserkennung.index');
  const { pruefeZusatzangabe, pruefeZusatzangabeMitKette } =
    await import('@/lib/domain/norm/norm.index');

  const text = ersetzeUnzulaessigeXmlZeichen(verweistext).trim();
  const { ladeGesetzeskandidaten } =
    await import('@/lib/import/gesetzesimport/gesetzesimport.index');
  const kandidaten = await ladeGesetzeskandidaten(meldungEmpfangen, kontext.gesetz);
  const aliasdiagnosen = new Set<string>();
  const bezeichnungen = bereiteMitgelieferteGesetzesbezeichnungenVor(kandidaten, (meldung) => {
    aliasdiagnosen.add(meldung);
  });
  const vorlaeufig = analysiereVerweistextZielgesetze(
    text,
    bezeichnungen,
    kontext.gesetz.normgeber,
  );
  const auswahl = { kandidaten, gewaehlt };
  // Vorläufige Kandidaten können andere Gesetzesangaben als der endgültige
  // Parse enthalten. Ihre Profilabfrage darf keine bindende Auswahl hinterlegen.
  const profilAuswahl = { kandidaten, gewaehlt: new Map(gewaehlt) };
  // Nur tatsächlich im Verweistext bestimmte Zielreferenzen benötigen ihren Text.
  // Der profilfreie Vorlauf kennt auch Canon-Ziele vor der endgültigen Grammatik.
  const geladen = new Set(alle.map((gesetz) => gesetzesreferenzSchluessel(gesetz)));
  for (const abschnitt of vorlaeufig) {
    const ziel = loeseZielgesetzAuf(abschnitt, alle, kontext.gesetz, profilAuswahl).referenz;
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
  const fehlendeCanonZiele = vorlaeufig.filter((abschnitt) => {
    if (abschnitt.gesetzRoh === undefined || abschnitt.praefix?.[0] !== 'Can.') return false;
    const ziel = loeseZielgesetzAuf(abschnitt, alle, kontext.gesetz, profilAuswahl);
    return ziel.referenz !== undefined && ziel.gefunden === undefined;
  });
  const { abschnitte: roh, ambiguitaeten } = analysiereVerweistext(
    text,
    (abschnitt) =>
      loeseZielgesetzAuf(abschnitt, alle, kontext.gesetz, profilAuswahl).gefunden?.normpraefix,
    bezeichnungen,
    kontext.gesetz.normgeber,
  );

  if (aliasdiagnosen.size) {
    const detail = [...aliasdiagnosen].join(' · ');
    meldePersistenzBefund(
      {
        typ: 'fehler',
        art: 'fehler',
        anlass: 'lesen',
        aenderungsstand: 'keine',
        grund: 'verweiserkennungEingeschraenkt',
        detail,
        text: `Die Erkennung von Gesetzesverweisen ist eingeschränkt. ${detail}`,
      },
      meldungEmpfangen,
    );
  }

  if (roh.length === 0) {
    return {
      art: 'fehler' as const,
      fehler: [{ art: 'sonst' as const, text: 'Es konnte keine Norm erkannt werden.' }],
    };
  }

  const abschnitte = loeseAmbiguitaeten(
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
  // einzelnen Fragmenten melden; alle übrigen Abschnitte weiterhin prüfen.
  const abschnitteFuerAufloesung = ohneElementstand
    ? abschnitte
    : abschnitte.filter(
        (abschnitt) =>
          !fehlendeCanonZiele.some(
            (fehlend) =>
              abschnitt.textStart >= fehlend.textStart && abschnitt.textStart < fehlend.textEnde,
          ),
      );
  const { fehlerListe, verweisziele } = loeseVerweiszieleAuf(
    abschnitteFuerAufloesung,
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
