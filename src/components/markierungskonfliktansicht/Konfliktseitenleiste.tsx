// Rahmen der Konfliktseitenleiste: Stil, Escape-Priorität, Rückmeldungen und Zusammensetzung.
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { Auswahl } from './MarkierungskonfliktFenster.helpers';
import {
  formatiereInternetImportBericht,
  istAuswahlBestaetigt,
} from './MarkierungskonfliktFenster.helpers';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useIconGroessen, useTextRollen } from '@/hooks/stil/useTextRollen';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type {
  AnzeigeGesetzKonflikte,
  KonfliktDetailErgebnis,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { fensterAussenPadding, pxSkaliert } from '@/lib/stil/paddingRollen';
import { DownloadSimple, ListChecks, Trash } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { bestaetigteZeile } from './MarkierungskonfliktFenster.helpers';
import { gesetzFehltTexte, nichtamtlicheTitelFehlenTexte } from './konfliktTexte';

import { KonfliktseitenleisteAuswahl, type VerweisBearbeiten } from './KonfliktseitenleisteAuswahl';
import { SammelverknuepfungInhalt, VerknuepfungsRueckmeldung } from './SammelverknuepfungInhalt';
import { useKonfliktaktionslauf } from './useKonfliktaktionslauf';
import { useKonfliktnavigation, type KonfliktzielOeffnen } from './useKonfliktnavigation';
import { useKonfliktDetail } from './useKonfliktDetail';
import { useKonfliktVerknuepfung } from './useKonfliktVerknuepfung';
export function Konfliktseitenleiste({
  auswahl,
  auswahlvorgang = 0,
  ladeGesetz,
  gesetze,
  verknuepfungsMoeglichkeit,
  wirdGeladen,
  onErfolgreicherImport,
  onAlleGeprueft,
  onAktionsNachfehler,
  aktionsAbschlussOffen,
  darfAktionStarten,
  registriereAbschluss,
  onKonfliktDetail,
  verweisBearbeiten,
  mobil,
}: {
  auswahl: Auswahl | null;
  /** Zählt die Auswahlen durch den Nutzer; eine neue Auswahl blendet die Auswahlrückmeldung aus. */
  auswahlvorgang?: number;
  ladeGesetz: GesetzLader | undefined;
  /** Für die Mehrfach-Aktionen unten – die beziehen sich auf ALLE aktuell
   *  angezeigten Konflikte, nicht nur auf `auswahl`. */
  gesetze: AnzeigeGesetzKonflikte[];
  verknuepfungsMoeglichkeit: { moeglich: boolean; fehler: string | null };
  wirdGeladen: boolean;
  /** Wird bei JEDEM erfolgreichen Gesetz-Import aufgerufen (Einzel-Button
   *  unten UND Sammel-Import) – der Elternteil klappt das jeweilige Gesetz
   *  daraufhin automatisch auf, sobald es nach dem Reload konkrete
   *  Konflikte zeigt (siehe MarkierungskonfliktFenster.tsx: wartetAufAufklappen). */
  onErfolgreicherImport: (gesetz: Gesetzesreferenz) => void;
  /** Wird beim Klick auf "Alle Markierungen neu prüfen" aufgerufen – der
   *  Elternteil klappt danach, analog zum initialen Laden, das erste Gesetz
   *  mit konkreten Konflikten auf, falls noch nichts aufgeklappt ist. Wartet auf
   *  die gemeinsam aktualisierte Liste samt allgemeinem Verknüpfungsangebot. */
  onAlleGeprueft: () => Promise<void>;
  onAktionsNachfehler?: () => void;
  /** Bestehender Unsicherheitszustand des Elternfensters; nur erfolgreiche Vollprüfung hebt ihn auf. */
  aktionsAbschlussOffen: boolean;
  darfAktionStarten?: () => boolean;
  registriereAbschluss?: (lauf: Promise<unknown>) => void;
  /** Meldet das bestätigte Detailergebnis der Auswahl (null bei neuem Prüfanlass). */
  onKonfliktDetail?: (detail: KonfliktDetailErgebnis | null) => void;
  /** Öffnet die Verweisbearbeitung auf dem Weg der jeweiligen App. */
  verweisBearbeiten: VerweisBearbeiten;
  mobil?: {
    bereich: 'auswahl' | 'alle';
    registriereAktionslauf: (lauf: Promise<unknown>) => void;
    konfliktzielOeffnen?: KonfliktzielOeffnen;
    detailZurRueckkehr?: Parameters<typeof useKonfliktDetail>[0]['detailZurRueckkehr'];
  };
}) {
  const textRollen = useTextRollen();
  const iconGroessen = useIconGroessen();
  const [allgemeineRueckmeldung, setAllgemeineRueckmeldung] = useState(false);
  const [hilfeOffen, setHilfeOffen] = useState(false);
  const mobileAuswahl = mobil?.bereich === 'auswahl';
  const mobilAktionslaufRegistrieren = mobil?.registriereAktionslauf;
  // Die geöffnete Hilfe erhält Escape vor dem allgemeinen Fenster-Schließen,
  // auch wenn sie nur per Hover geöffnet wurde und keinen Tastaturfokus hat.
  useEffect(() => {
    if (!hilfeOffen || mobil) return;
    function schliesseHilfe(ereignis: KeyboardEvent) {
      if (ereignis.key !== 'Escape') return;
      ereignis.preventDefault();
      ereignis.stopImmediatePropagation();
      setHilfeOffen(false);
    }
    window.addEventListener('keydown', schliesseHilfe, true);
    return () => window.removeEventListener('keydown', schliesseHilfe, true);
  }, [hilfeOffen, mobil]);

  const uiFaktor = useUiSkalierungsFaktor();
  const buttonRollen = useButtonRollen();
  const abstandRollen = useAbstandRollen();
  const [verknuepfungsMeldung, setVerknuepfungsMeldung] = useState<string | null>(null);
  const [verknuepfungsFehler, setVerknuepfungsFehler] = useState<string | null>(null);
  const {
    laeuft,
    aktionsStartErlaubt,
    pruefungStatus,
    importBericht,
    einzelImportFehler,
    setEinzelImportFehler,
    auswahlIdentitaet,
    aktionsFehler,
    setAktionsFehler,
    ausfuehren,
    fehlendeGesetze,
    gibtKonflikteZumLoeschen,
    importAlleFehlenden,
    alleMarkierungenNeuPruefen,
    alleMarkierungenLoeschen,
    loescheAuswahl,
    loeschRueckmeldung,
  } = useKonfliktaktionslauf({
    auswahl,
    mobil: !!mobil,
    auswahlvorgang,
    gesetze,
    wirdGeladen,
    aktionsAbschlussOffen,
    darfAktionStarten,
    registriereAbschluss: (lauf) => {
      registriereAbschluss?.(lauf);
      mobilAktionslaufRegistrieren?.(lauf);
    },
    onAktionsNachfehler,
    onAlleGeprueft,
    onErfolgreicherImport,
    verknuepfungsMeldung,
    verknuepfungsFehler,
    setVerknuepfungsFehler,
    setAllgemeineRueckmeldung,
    setHilfeOffen,
  });
  const buttonStil: React.CSSProperties = {
    ...buttonRollen.sekundaerKompakt(laeuft || wirdGeladen || aktionsAbschlussOffen),
    ...(mobil && { minHeight: buttonRollen.iconButton().minHeight }),
    // Gleicher Abstand am linken Rand und zwischen Icon und Text (8 px bei Faktor 1).
    padding: buttonRollen.paddingFaktorKompakt(1, 8 / 14),
    display: 'grid',
    gridTemplateColumns: `${iconGroessen.standard}px minmax(0, 1fr)`,
    alignItems: 'center',
    gap: abstandRollen.standard,
    width: '100%',
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
    boxSizing: 'border-box',
    textAlign: 'left',
    marginBottom: pxSkaliert(6, uiFaktor),
    background: 'var(--bg-panel)',
  };
  const { detail, detailLaeuft } = useKonfliktDetail({
    auswahl,
    detailZurRueckkehr: mobil?.detailZurRueckkehr,
    mobil: !!mobil,
    gesetze,
    wirdGeladen,
    aktionsAbschlussOffen,
    aktionsStartErlaubt,
    registriereAbschluss,
    auswahlIdentitaet,
    setAktionsFehler,
    setEinzelImportFehler,
    onKonfliktDetail,
  });
  // Auswahlaktionen erst nach bestätigtem Detailergebnis; die Liste bleibt bedienbar.
  const auswahlGesperrt = !!auswahl && !istAuswahlBestaetigt(auswahl, detail);
  const {
    verknuepfungMoeglich,
    ausgangMoeglich,
    zielAngebot,
    moeglichkeitsFehler,
    zeile,
    verknuepfen,
  } = useKonfliktVerknuepfung({
    auswahl,
    detail,
    gesetze,
    aktionsAbschlussOffen,
    verknuepfungsMoeglichkeit,
    onAktionsNachfehler,
    aktionsStartErlaubt,
    ausfuehren,
    setVerknuepfungsMeldung,
    setVerknuepfungsFehler,
    setAllgemeineRueckmeldung,
    setHilfeOffen,
  });
  const navigation = useKonfliktnavigation(
    auswahl,
    laeuft || wirdGeladen || detailLaeuft ? null : detail,
    mobil?.konfliktzielOeffnen,
    darfAktionStarten,
  );
  const rueckmeldung = { meldung: verknuepfungsMeldung, fehler: verknuepfungsFehler };
  const importBerichtZeilen: string[] = formatiereInternetImportBericht(importBericht);
  const zeigeAuswahl = !mobil || mobileAuswahl;
  const auswahlFehler =
    aktionsFehler?.auswahlIdentitaet === auswahlIdentitaet &&
    (aktionsFehler?.bereich === 'auswahl' || (mobileAuswahl && aktionsFehler?.bereich === 'alle'))
      ? aktionsFehler.text
      : null;

  return (
    <div
      style={
        mobil
          ? { padding: abstandRollen.standard, overflowWrap: 'anywhere' }
          : {
              width: pxSkaliert(330, uiFaktor),
              maxWidth: '55%',
              flexShrink: 0,
              borderLeft: '1px solid var(--trenner-ebene)',
              padding: fensterAussenPadding(uiFaktor),
              overflowY: 'auto',
            }
      }
    >
      {!mobil && (
        <TextAnzeige
          element="div"
          style={{ ...textRollen.standardtextBetont, marginBottom: pxSkaliert(10, uiFaktor) }}
          text={auswahl ? 'Aktionen für den ausgewählten Konflikt' : 'Keine Auswahl'}
        />
      )}
      {!!zeigeAuswahl && (
        <>
          {!!mobileAuswahl && <Konflikterklaerung auswahl={auswahl} detail={detail} />}

          <KonfliktseitenleisteAuswahl
            ladeGesetz={ladeGesetz}
            verweisBearbeiten={verweisBearbeiten}
            mobil={!!mobil}
            ausgangOeffnen={navigation.ausgangOeffnen}
            zielOeffnen={navigation.zielOeffnen}
            destruktiverStil={mobil ? textRollen.destruktiverAktionstext : undefined}
            auswahl={auswahl}
            laeuft={laeuft}
            wirdGeladen={wirdGeladen || auswahlGesperrt}
            aktionsAbschlussOffen={aktionsAbschlussOffen}
            buttonStil={buttonStil}
            textRollen={textRollen}
            iconGroessen={iconGroessen}
            abstandRollen={abstandRollen}
            uiFaktor={uiFaktor}
            ausfuehren={ausfuehren}
            loescheAuswahl={loescheAuswahl}
            verknuepfen={verknuepfen}
            zielAngebot={zielAngebot}
            zeile={zeile}
            ausgangMoeglich={ausgangMoeglich}
            einzelImportFehler={einzelImportFehler}
            setEinzelImportFehler={setEinzelImportFehler}
            auswahlIdentitaet={auswahlIdentitaet}
            onErfolgreicherImport={onErfolgreicherImport}
          />
          {!!detailLaeuft && (
            <TextAnzeige
              element="div"
              style={{ ...textRollen.standardtext, color: 'var(--text-sekundaer)' }}
              text={'Wird geprüft …'}
            />
          )}
          {loeschRueckmeldung?.bereich === 'auswahl' && (
            <TextAnzeige
              element="div"
              style={{ ...textRollen.standardtext, color: 'var(--text-sekundaer)' }}
              text={loeschRueckmeldung.text}
            />
          )}
          {!!mobileAuswahl && (
            <VerknuepfungsRueckmeldung
              meldung={rueckmeldung.meldung}
              fehler={rueckmeldung.fehler}
            />
          )}
          {!!auswahlFehler && (
            <TextAnzeige element="div" style={textRollen.fehlertext} text={auswahlFehler} />
          )}
        </>
      )}
      {!mobil && (
        <>
          <div
            style={{
              borderTop: '1px solid var(--trenner-ebene)',
              margin: `${pxSkaliert(25, uiFaktor)}px 0 ${pxSkaliert(12, uiFaktor)}px`,
            }}
          />
          <TextAnzeige
            element="div"
            style={{ ...textRollen.standardtextBetont, marginBottom: pxSkaliert(10, uiFaktor) }}
            text={'Aktionen für mehrere Konflikte'}
          />
        </>
      )}
      {!mobileAuswahl && (
        <>
          <SammelverknuepfungInhalt
            mobil={!!mobil}
            moeglich={verknuepfungMoeglich}
            moeglichkeitsFehler={moeglichkeitsFehler}
            buttonStil={buttonStil}
            gesperrt={laeuft || wirdGeladen || aktionsAbschlussOffen}
            verknuepfen={() => verknuepfen('alle')}
            rueckmeldung={rueckmeldung}
            allgemeineRueckmeldung={allgemeineRueckmeldung}
            aktionsFehler={aktionsFehler?.bereich === 'alle' ? aktionsFehler.text : null}
            hilfeOffen={hilfeOffen}
            setHilfeOffen={setHilfeOffen}
          >
            <>
              {fehlendeGesetze.length > 0 && (
                <button
                  style={buttonStil}
                  disabled={laeuft || wirdGeladen || aktionsAbschlussOffen}
                  onClick={importAlleFehlenden}
                >
                  <DownloadSimple
                    size={iconGroessen.standard}
                    weight="regular"
                    aria-hidden="true"
                  />
                  <TextAnzeige text={'Fehlende Rechtstexte aus dem Internet importieren'} />
                </button>
              )}
              {importBericht.length > 0 && (
                <div
                  style={{
                    ...textRollen.standardtext,
                    color: 'var(--text-sekundaer)',
                    marginBottom: pxSkaliert(6, uiFaktor),
                  }}
                >
                  {importBerichtZeilen.map((zeile, i) => (
                    <TextAnzeige
                      element="div"
                      key={i}
                      style={{
                        color: zeile.startsWith('✓')
                          ? 'var(--text-sekundaer)'
                          : textRollen.fehlertext.color,
                      }}
                      text={zeile}
                    />
                  ))}
                </div>
              )}
              {!!gibtKonflikteZumLoeschen && (
                <button
                  style={
                    mobil ? { ...buttonStil, ...textRollen.destruktiverAktionstext } : buttonStil
                  }
                  disabled={laeuft || wirdGeladen || aktionsAbschlussOffen}
                  onClick={alleMarkierungenLoeschen}
                >
                  <Trash size={iconGroessen.standard} weight="regular" aria-hidden="true" />
                  <TextAnzeige text={'Alle betroffenen Markierungen löschen'} />
                </button>
              )}
              {loeschRueckmeldung?.bereich === 'alle' && (
                <TextAnzeige
                  element="div"
                  style={{
                    ...textRollen.standardtext,
                    color: 'var(--text-sekundaer)',
                    marginBottom: abstandRollen.gross,
                  }}
                  text={loeschRueckmeldung.text}
                />
              )}
              <button
                style={{
                  ...buttonStil,
                  ...buttonRollen.sekundaerKompakt(laeuft || wirdGeladen),
                  padding: buttonStil.padding,
                  whiteSpace: buttonStil.whiteSpace,
                  background: buttonStil.background,
                }}
                disabled={laeuft || wirdGeladen}
                onClick={alleMarkierungenNeuPruefen}
              >
                <ListChecks size={iconGroessen.standard} weight="regular" aria-hidden="true" />
                <TextAnzeige
                  text={
                    pruefungStatus === 'laeuft'
                      ? 'Prüfung läuft …'
                      : pruefungStatus === 'fertig'
                        ? 'Prüfung durchgeführt ✓'
                        : 'Alle Markierungen neu prüfen'
                  }
                />
              </button>
            </>
          </SammelverknuepfungInhalt>
        </>
      )}
    </div>
  );
}

function Konflikterklaerung({
  auswahl,
  detail,
}: {
  auswahl: Auswahl | null;
  detail: KonfliktDetailErgebnis | null;
}) {
  const textRollen = useTextRollen();
  if (!auswahl || !detail || !istAuswahlBestaetigt(auswahl, detail)) return null;
  let erklaerung: string | undefined;
  switch (auswahl.art) {
    case 'zeile':
      erklaerung = bestaetigteZeile(auswahl, detail)?.erlaeuterung;
      break;
    case 'datensatz':
      erklaerung = gesetzFehltTexte.erlaeuterung(auswahl.gesetz.kurztitel);
      break;
    case 'nichtamtlicheTitelXmlFehlt':
      erklaerung = nichtamtlicheTitelFehlenTexte.erlaeuterung;
      break;
  }
  return erklaerung ? (
    <TextAnzeige element="div" style={textRollen.standardtext} text={erklaerung} />
  ) : null;
}
