// markierungskonflikteXML.ts
//
// Reine, zustandslose Bau- und Patch-Funktionen für MarkierungskonflikteXML (Lesen: markierungskonflikteXML.lesen.ts)
// (markierungskonflikte.xml) – kein Datei-I/O, kein Modulzustand. Teil des
// Submoduls markierungs-xml; Speicherung der Konflikte liegt in
// lib/markierungen/markierungskonflikte/konfliktspeicher.

// Baut einen Block mit dem Tag der Markierungsart. Der eigene Konflikt bleibt ohne Gesetzattribut.
// Zielkonflikte tragen das gesetz-Attribut; veränderte und fehlende Zielnormen
// desselben Gesetzes stehen in getrennten Konfliktelementen mit je einer
// <bezeichnung> pro betroffener Zielnorm. Zusätzlich gespeicherte
// Vorschauangaben (Bezugstext, Verweistext, aktuelle Bezeichnung und
// Mehrdeutigkeit der Ausgangsstelle) verändern die Identität nicht.

import type {
  Ausgangsvorschau,
  GesetzKonflikte,
  KonfliktEintrag,
  ZielKonfliktMitNormen,
} from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';
import { vergleicheMarkierungsposition } from './markierungsReihenfolge';
import {
  berechneZielKonflikte,
  bestimmeAusgangsvorschau,
  bestimmeMarkierungsangaben,
  identitaetsSchluessel,
  ordneZielKonflikte,
  pruefeMarkierung,
} from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import { escapeXML, liesXmlWurzel, optionaleXmlAttribut } from '@/lib/utils/xmlVerarbeitung';
import { bauTextstelleZeilen, TAG_VON_TYP } from './markierungsXML';
import {
  XML_KONFLIKTART,
  parseKonfliktEintraege,
  parseNichtamtlicheTitelXmlFehlt,
  type GeparsterKonfliktEintrag,
} from './markierungskonflikteXML.lesen';
import { bezeichnungAusgangsstelle } from '@/lib/domain/app/ausgangsstelle';
import {
  gesetzesreferenzSchluessel,
  liesPflichtNormgeber,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';

function pflicht(wert: string | undefined, angabe: string): string {
  if (wert === undefined) throw new Error(`${angabe} fehlt im Konflikteintrag.`);
  return wert;
}

/** Ausgangsstelle wie im Markierungs-XML, ergänzt um `aktuell` bzw. `mehrdeutig`. */
function ausgangsstelleKonfliktTag(k: KonfliktEintrag): string {
  if (k.ausgangsstelleAktuell !== undefined && k.ausgangsstelleMehrdeutig)
    throw new Error('Aktuelle Bezeichnung und Mehrdeutigkeit schließen sich aus.');
  const tag = k.ausgangsstelle.typ === 'ueberschrift' ? 'gliederungskennzahl' : 'bezeichnung';
  const attribute =
    optionaleXmlAttribut('aktuell', k.ausgangsstelleAktuell) +
    (k.ausgangsstelleMehrdeutig ? ' mehrdeutig="true"' : '');
  return `<${tag}${attribute}>${escapeXML(bezeichnungAusgangsstelle(k.ausgangsstelle))}</${tag}>`;
}

function baueZielKonfliktZeilen(z: ZielKonfliktMitNormen): string[] {
  const kopf = `            <konflikt typ="${XML_KONFLIKTART[z.typ]}" gesetz="${escapeXML(z.gesetz.kurztitel)}"${optionaleXmlAttribut('normgeber', z.gesetz.normgeber)}`;
  // Ein fehlendes Zielgesetz bleibt ein leeres Element.
  if (z.typ === 'zielGesetzFehlt') return [`${kopf}/>`];
  if (z.bezeichnungen.length === 0)
    throw new Error('Ein Zielnormkonflikt benötigt mindestens eine Bezeichnung.');
  return [
    `${kopf}>`,
    ...z.bezeichnungen.map(
      (b) =>
        `                <bezeichnung${b.befund === 'nichtEindeutig' ? ' mehrdeutig="true"' : ''}>${escapeXML(b.bezeichnung)}</bezeichnung>`,
    ),
    '            </konflikt>',
  ];
}

function baueMarkierungBlock(k: KonfliktEintrag): string {
  const zeilen: string[] = [`        <${TAG_VON_TYP[k.markierungstyp]}>`];
  if (k.eigenerKonflikt)
    zeilen.push(`            <konflikt typ="${XML_KONFLIKTART[k.eigenerKonflikt]}"/>`);
  // Ein Zielgesetz kann getrennte Einträge für veränderte und fehlende Zielnormen haben.
  for (const z of k.zielKonflikte) zeilen.push(...baueZielKonfliktZeilen(z));
  zeilen.push(`            ${ausgangsstelleKonfliktTag(k)}`);
  if (k.textstelle) {
    zeilen.push(
      '            <textstelle>',
      bauTextstelleZeilen(k.textstelle),
      '            </textstelle>',
      `            <bezugstext>${escapeXML(pflicht(k.bezugstext, 'Bezugstext'))}</bezugstext>`,
    );
  } else if (k.markierungstyp === 'kommentar') {
    zeilen.push(`            <kommentartext>${escapeXML(k.kommentarText ?? '')}</kommentartext>`);
  }
  if (k.markierungstyp === 'verweismarkierung')
    zeilen.push(
      `            <verweistext>${escapeXML(pflicht(k.verweistext, 'Verweistext'))}</verweistext>`,
    );
  zeilen.push(`        </${TAG_VON_TYP[k.markierungstyp]}>`);
  return zeilen.join('\n');
}

// nichtamtlicheTitelXmlFehlt (siehe markierungskonfliktPruefung.ts) gilt fürs GANZE Gesetz,
// nicht für eine einzelne Markierung – deshalb kein Markierungsblock,
// sondern ein eigenständiges <konflikt typ="nichtamtliche-titel-xml-fehlt"/> DIREKT unter <gesetz>,
// vor den Markierungsblöcken (siehe Vorlage des Nutzers). Kann zusammen
// mit ganz normalen Markierungsblöcken auftreten (anders als gesetzFehlt).
export function baueGesetzBlock(g: GesetzKonflikte): string {
  if (g.fehlendesGesetz) {
    return [
      `    <gesetz kurztitel="${escapeXML(g.gesetz.kurztitel)}"${optionaleXmlAttribut('normgeber', g.gesetz.normgeber)}>`,
      `        <konflikt typ="${XML_KONFLIKTART.gesetzFehlt}"/>`,
      '    </gesetz>',
    ].join('\n');
  }
  return [
    `    <gesetz kurztitel="${escapeXML(g.gesetz.kurztitel)}"${optionaleXmlAttribut('normgeber', g.gesetz.normgeber)}>`,
    g.nichtamtlicheTitelXmlFehlt
      ? `        <konflikt typ="${XML_KONFLIKTART.nichtamtlicheTitelXmlFehlt}"/>`
      : undefined,
    g.eintraege.length > 0
      ? [...g.eintraege].sort(vergleicheMarkierungsposition).map(baueMarkierungBlock).join('\n')
      : undefined,
    '    </gesetz>',
  ]
    .filter((z): z is string => z !== undefined)
    .join('\n');
}

// 'Eintrag'-Teil von patchReferenzierendesGesetz: berechnet den gepatchten
// KonfliktEintrag für GENAU EINE live geladene MarkierungsEintrag, oder
// undefined, wenn dafür (mehr) kein Konflikt besteht. Nur die Zielkonflikte zu
// `betroffene` werden neu berechnet; übrige Zielkonflikte samt Zielnormen und
// die Ausgangsvorschau bleiben wie gespeichert. Markierungsangaben stammen aus
// der live geladenen Markierung.
function patchEinzelnenReferenzierendenEintrag(
  eintrag: MarkierungsEintrag,
  bestehendeNachSchluessel: Map<string, GeparsterKonfliktEintrag>,
  eigenesGesetz: GesetzDarstellung,
  alleGesetze: GesetzDarstellung[],
  betroffene: Set<string>,
): KonfliktEintrag | undefined {
  const schluessel = identitaetsSchluessel(eintrag);
  const bestehenderEintrag = bestehendeNachSchluessel.get(schluessel);
  const zielKonflikteAndere =
    bestehenderEintrag?.zielKonflikte.filter(
      (z) => !betroffene.has(gesetzesreferenzSchluessel(z.gesetz)),
    ) ?? [];
  const zielKonflikteNeu = berechneZielKonflikte(eintrag, eigenesGesetz, alleGesetze, betroffene);

  const eigenerKonflikt = bestehenderEintrag?.eigenerKonflikt;
  // Zusammengeführt wieder in Verweisreihenfolge, je Zielgesetz veränderte vor fehlenden.
  const zielKonflikte = ordneZielKonflikte(eintrag, eigenesGesetz, [
    ...zielKonflikteAndere,
    ...zielKonflikteNeu,
  ]);
  if (!eigenerKonflikt && zielKonflikte.length === 0) return undefined; // vollständig aufgelöst

  return {
    eigenerKonflikt,
    zielKonflikte,
    ...bestimmeMarkierungsangaben(eintrag),
    ...(bestehenderEintrag
      ? ausgangsvorschauVon(bestehenderEintrag)
      : bestimmeAusgangsvorschau(eigenesGesetz, eintrag.ausgangsstelle)),
  };
}

function ausgangsvorschauVon(e: Ausgangsvorschau): Ausgangsvorschau {
  return {
    ...(e.ausgangsstelleAktuell !== undefined
      ? { ausgangsstelleAktuell: e.ausgangsstelleAktuell }
      : {}),
    ...(e.ausgangsstelleMehrdeutig ? { ausgangsstelleMehrdeutig: true as const } : {}),
  };
}

/**
 * Patcht den <gesetz>-Block EINES referenzierenden (selbst NICHT
 * betroffenen) Gesetzes: entfernt aus allen bestehenden Einträgen die
 * Zielkonflikte zu `betroffene` und berechnet sie anhand der aktuell
 * geladenen Markierungen neu – der eigene Konflikt (eigener Bezugskonflikt) sowie
 * Zielkonflikte zu anderen, unveränderten Gesetzen bleiben dabei unangetastet
 * (siehe Absprache). Gibt undefined zurück, wenn danach kein Konflikt mehr
 * übrig bleibt (Block wird dann aus markierungskonflikte.xml entfernt).
 */
export function patchReferenzierendesGesetz(
  rohBlock: string | undefined,
  eintraege: MarkierungsEintrag[],
  eigenesGesetz: GesetzDarstellung,
  alleGesetze: GesetzDarstellung[],
  betroffene: Set<string>,
): GesetzKonflikte | undefined {
  // Stryker disable next-line ArrayDeclaration: äquivalent geprüft – der
  // Inhalt des []-Fallbacks wirkt sich nie auf ein beobachtbares Ergebnis
  // aus, da `bestehende` unten nur in `bestehendeNachSchluessel` (keyed by
  // e.schluessel) landet und identitaetsSchluessel() nie undefined liefert.
  const bestehende = rohBlock ? parseKonfliktEintraege(rohBlock) : [];
  const bestehendeNachSchluessel = new Map(bestehende.map((e) => [e.schluessel, e]));
  // nichtamtlicheTitelXmlFehlt wird hier NICHT neu berechnet (dafür bräuchte es u.a.
  // nichtamtlicheTitelVorhanden, was patchReferenzierendesGesetz bewusst
  // nicht bekommt – es geht hier nur um Zielkonflikte zu `betroffene`,
  // siehe Funktionskommentar): der bestehende Zustand bleibt unverändert
  // erhalten, exakt wie eigenerKonflikt pro Eintrag unten.
  const nichtamtlicheTitelXmlFehlt = rohBlock ? parseNichtamtlicheTitelXmlFehlt(rohBlock) : false;

  const neueEintraege: KonfliktEintrag[] = [];
  for (const eintrag of eintraege) {
    const patched = patchEinzelnenReferenzierendenEintrag(
      eintrag,
      bestehendeNachSchluessel,
      eigenesGesetz,
      alleGesetze,
      betroffene,
    );
    if (patched) neueEintraege.push(patched);
  }

  // Bestehende Einträge, zu denen KEINE live geladene Markierung mehr
  // existiert (Markierung wurde zwischenzeitlich gelöscht): deren
  // Zielkonflikte zu `betroffene` sind damit ebenfalls hinfällig – bleiben
  // aber nur relevant, falls sie AUSSCHLIESSLICH `betroffene` betrafen (sonst
  // wären sie oben schon über eine andere, noch existierende Markierung
  // verarbeitet worden). Da die Markierung selbst nicht mehr existiert, kann
  // so ein Eintrag ohnehin nicht mehr korrekt neu gebaut werden (keine
  // aktuelle textstelle verfügbar) – er wird daher schlicht fallengelassen,
  // unabhängig davon, ob er noch unbetroffene Zielkonflikte enthielt.

  if (neueEintraege.length === 0 && !nichtamtlicheTitelXmlFehlt) return undefined;
  return {
    gesetz: {
      kurztitel: eigenesGesetz.kurztitel,
      normgeber: eigenesGesetz.normgeber,
    },
    nichtamtlicheTitelXmlFehlt: nichtamtlicheTitelXmlFehlt || undefined,
    eintraege: neueEintraege,
  };
}

/**
 * Patcht GENAU EINEN Markierungsblock im `<gesetz>`-Block DES EIGENEN
 * Gesetzes (nicht referenzierend, siehe patchReferenzierendesGesetz oben) –
 * für die gezielte Einzeleintrags-Prüfung nach Konfliktaktionen im
 * Markierungskonflikte-Fenster, bei denen genau EIN Eintrag sich geändert hat
 * (siehe markierungskonflikteSpeicher.ts: pruefeEineMarkierungSelektiv). Alle
 * ANDEREN Einträge des Blocks behalten ihren bisherigen Konfliktstatus
 * (Befunde und Vorschauangaben werden 1:1 aus dem Rohtext übernommen,
 * NICHT neu berechnet); die Markierungsangaben (Textstelle, Bezugstext,
 * Kommentar- und Verweistext) stammen aus den LIVE geladenen Einträgen.
 *
 * Der XML-Schreiber ordnet Überschriften nach Gliederungskennzahl vor Normen;
 * innerhalb der Norm gelten Präfix und Textposition. Die Eingabereihenfolge
 * beeinflusst die gespeicherte Reihenfolge nicht.
 *
 * `geaenderterSchluessel` identifiziert den einzigen Eintrag, der frisch
 * bewertet wird: existiert er noch unter `alleLiveEintraege` (Bearbeiten-
 * Fall, z.B. "Mit aktueller Norm verknüpfen"), wird er über pruefeMarkierung()
 * neu geprüft; existiert er dort nicht mehr (Löschen-Fall – er taucht dann
 * gar nicht erst in der Schleife unten auf), wird sein bisheriger
 * Konflikt-Datensatz automatisch ersatzlos weggelassen, OHNE erneute Prüfung
 * (für eine nicht mehr existierende Markierung gäbe es nichts sinnvoll neu
 * zu bewerten).
 *
 * `nichtamtlicheTitelXmlFehlt` wird IMMER frisch vom Aufrufer übergeben (siehe
 * dort: billige Berechnung über die volle, ohnehin geladene Eintragsliste
 * des Gesetzes) – nichtamtlicheTitelXmlFehlt hängt an ALLEN Markierungen des Gesetzes, nicht
 * nur am gepatchten Einzeleintrag, kann sich also auch bei einer
 * Einzelaktion mit ändern (z.B. letzte Markierung im nichtamtlichen Titel einzeln
 * gelöscht).
 *
 * Gibt undefined zurück, wenn danach kein Konflikt mehr übrig bleibt (Block
 * wird dann aus markierungskonflikte.xml entfernt).
 */
// 'Eintrag'-Teil von patchEigenenEintrag: liefert die (0, 1 oder mehrere)
// KonfliktEintrag-Objekte für GENAU EINE live geladene MarkierungsEintrag –
// entweder frisch geprüft (der eine geänderte Eintrag) oder 1:1 aus dem alten
// Block übernommen (alle anderen, siehe Funktionskommentar unten).
function patchEinzelnenEigenenEintrag(
  live: MarkierungsEintrag,
  geaenderterSchluessel: string,
  bestehendeNachSchluessel: Map<string, GeparsterKonfliktEintrag>,
  eigenesGesetz: GesetzDarstellung,
  alleGesetze: GesetzDarstellung[],
  nichtamtlicheTitelVorhanden: Set<string>,
): KonfliktEintrag[] {
  const schluessel = identitaetsSchluessel(live);
  if (schluessel === geaenderterSchluessel) {
    return pruefeMarkierung(live, eigenesGesetz, alleGesetze, nichtamtlicheTitelVorhanden);
  }
  const alt = bestehendeNachSchluessel.get(schluessel);
  if (!alt) return []; // dieser Eintrag hatte bisher gar keinen Konflikt
  // Befunde und Vorschauangaben bleiben wie gespeichert; Markierungsangaben live.
  const { schluessel: _schluessel, ...gespeichert } = alt;
  return [{ ...gespeichert, ...bestimmeMarkierungsangaben(live) }];
}

export function patchEigenenEintrag(
  rohBlock: string | undefined,
  gesetz: Gesetzesreferenz,
  geaenderterSchluessel: string,
  alleLiveEintraege: MarkierungsEintrag[],
  eigenesGesetz: GesetzDarstellung,
  alleGesetze: GesetzDarstellung[],
  nichtamtlicheTitelVorhanden: Set<string>,
  nichtamtlicheTitelXmlFehlt: boolean,
): GesetzKonflikte | undefined {
  // Stryker disable next-line ArrayDeclaration: äquivalent geprüft, siehe
  // Begründung bei der gleichen Konstruktion in patchReferenzierendesGesetz
  // oben.
  const bestehende = rohBlock ? parseKonfliktEintraege(rohBlock) : [];
  const bestehendeNachSchluessel = new Map(bestehende.map((e) => [e.schluessel, e]));

  const neueEintraege: KonfliktEintrag[] = [];
  for (const live of alleLiveEintraege) {
    neueEintraege.push(
      ...patchEinzelnenEigenenEintrag(
        live,
        geaenderterSchluessel,
        bestehendeNachSchluessel,
        eigenesGesetz,
        alleGesetze,
        nichtamtlicheTitelVorhanden,
      ),
    );
  }

  if (neueEintraege.length === 0 && !nichtamtlicheTitelXmlFehlt) return undefined;
  return {
    gesetz,
    nichtamtlicheTitelXmlFehlt: nichtamtlicheTitelXmlFehlt || undefined,
    eintraege: neueEintraege,
  };
}

/** Liest die vollständige Gesetzesreferenz eines Konfliktcontainers. */
export function gesetzesreferenzAusBlock(roh: string): Gesetzesreferenz {
  const el = liesXmlWurzel(roh, 'gesetz');
  return {
    kurztitel: el.getAttribute('kurztitel') ?? '',
    normgeber: liesPflichtNormgeber(el.getAttribute('normgeber') ?? undefined),
  };
}
