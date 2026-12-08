// Auswahlbezogene Aktionen für Datensatz, fehlende Titeldatei und Konfliktzeile.
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { Auswahl } from './MarkierungskonfliktFenster.helpers';
import { zuLoeschauftrag } from './MarkierungskonfliktFenster.helpers';
import { verknuepfungsBeschriftung, entfernungsBeschriftung } from './konfliktTexte';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { oeffneInternesZiel } from '@/lib/plattform/interneNavigationSenden';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useIconGroessen, useTextRollen } from '@/hooks/stil/useTextRollen';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import { importFehlenderNormen } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { nativeBestaetigung } from '@/lib/plattform/tauriHelpers';
import { pxSkaliert } from '@/lib/stil/paddingRollen';
import {
  ArrowSquareOut,
  DownloadSimple,
  Link,
  LinkBreak,
  PencilSimple,
  Trash,
} from '@phosphor-icons/react';

import type { useKonfliktaktionslauf } from './useKonfliktaktionslauf';
import type { useKonfliktVerknuepfung } from './useKonfliktVerknuepfung';
/** Öffnet die Bearbeitung der Verweismarkierung auf dem Weg der jeweiligen App. */
export type VerweisBearbeiten = (
  gesetz: Gesetzesreferenz,
  ladeGesetz: GesetzLader,
  eintrag: MarkierungsEintrag,
  meldungEmpfangen: AktionsMeldungEmpfaenger,
) => Promise<void>;

export function KonfliktseitenleisteAuswahl({
  auswahl,
  ladeGesetz,
  verweisBearbeiten,
  mobil,
  ausgangOeffnen,
  zielOeffnen,
  destruktiverStil,
  laeuft,
  wirdGeladen,
  aktionsAbschlussOffen,
  buttonStil,
  textRollen,
  iconGroessen,
  uiFaktor,
  ausfuehren,
  loescheAuswahl,
  verknuepfen,
  zielAngebot,
  zeile,
  ausgangMoeglich,
  einzelImportFehler,
  setEinzelImportFehler,
  auswahlIdentitaet,
  onErfolgreicherImport,
}: {
  auswahl: Auswahl | null;
  ladeGesetz: GesetzLader | undefined;
  verweisBearbeiten: VerweisBearbeiten;
  mobil: boolean;
  ausgangOeffnen?: () => void;
  zielOeffnen?: () => void;
  destruktiverStil?: React.CSSProperties;
  laeuft: boolean;
  wirdGeladen: boolean;
  aktionsAbschlussOffen: boolean;
  buttonStil: React.CSSProperties;
  textRollen: ReturnType<typeof useTextRollen>;
  iconGroessen: ReturnType<typeof useIconGroessen>;
  abstandRollen: ReturnType<typeof useAbstandRollen>;
  uiFaktor: number;
  ausfuehren: ReturnType<typeof useKonfliktaktionslauf>['ausfuehren'];
  loescheAuswahl: ReturnType<typeof useKonfliktaktionslauf>['loescheAuswahl'];
  verknuepfen: ReturnType<typeof useKonfliktVerknuepfung>['verknuepfen'];
  zielAngebot: ReturnType<typeof useKonfliktVerknuepfung>['zielAngebot'];
  zeile: ReturnType<typeof useKonfliktVerknuepfung>['zeile'];
  ausgangMoeglich: boolean;
  einzelImportFehler: ReturnType<typeof useKonfliktaktionslauf>['einzelImportFehler'];
  setEinzelImportFehler: ReturnType<typeof useKonfliktaktionslauf>['setEinzelImportFehler'];
  auswahlIdentitaet: string | null;
  onErfolgreicherImport: (gesetz: Gesetzesreferenz) => void;
}) {
  function renderZielAktionen() {
    if (!zeile || auswahl?.art !== 'zeile' || !zielAngebot) return null;

    const verweisziele = zeile.verweisziele;
    return (
      <>
        {!mobil && zeile.zeilenart === 'zielNormUnpassend' && verweisziele.length === 1 && (
          <button
            style={buttonStil}
            disabled={laeuft || wirdGeladen || aktionsAbschlussOffen}
            onClick={() =>
              void ausfuehren(
                () =>
                  oeffneInternesZiel({
                    gesetz: zeile.zielgesetz!,
                    ziel: {
                      type: 'norm',
                      bezeichnung: verweisziele[0]!.bezeichnung,
                    },
                  }),
                'auswahl',
                'Das Ziel konnte nicht an das Hauptfenster übergeben werden.',
              )
            }
          >
            <ArrowSquareOut size={iconGroessen.standard} weight="regular" aria-hidden="true" />
            <TextAnzeige text={'Zielnorm öffnen'} />
          </button>
        )}
        <button
          style={buttonStil}
          disabled={laeuft || wirdGeladen || aktionsAbschlussOffen}
          onClick={() => {
            if (!ladeGesetz) return;
            return ausfuehren(
              (meldungEmpfangen) =>
                verweisBearbeiten(
                  auswahl.gesetz,
                  ladeGesetz,
                  zielAngebot.eintrag,
                  meldungEmpfangen,
                ),
              'auswahl',
              mobil
                ? 'Das Formular zum Bearbeiten des Verweises konnte nicht geöffnet werden.'
                : 'Das Fenster zum Bearbeiten des Verweises konnte nicht geöffnet werden.',
            );
          }}
        >
          <PencilSimple size={iconGroessen.standard} weight="regular" aria-hidden="true" />
          <TextAnzeige text={'Verweis bearbeiten'} />
        </button>{' '}
        {zielAngebot.verknuepfen ? (
          <button
            style={buttonStil}
            disabled={laeuft || wirdGeladen || aktionsAbschlussOffen}
            onClick={() => verknuepfen('ziel')}
          >
            <Link size={iconGroessen.standard} weight="regular" aria-hidden="true" />
            <TextAnzeige text={verknuepfungsBeschriftung(verweisziele.length)} />
          </button>
        ) : null}
        {zielAngebot.entfernen ? (
          <button
            style={buttonStil}
            disabled={laeuft || wirdGeladen || aktionsAbschlussOffen}
            onClick={() => verknuepfen('entfernen')}
          >
            <LinkBreak size={iconGroessen.standard} weight="regular" aria-hidden="true" />
            <TextAnzeige text={entfernungsBeschriftung(verweisziele.length)} />
          </button>
        ) : null}
      </>
    );
  }

  function renderOeffnungsaktion(text: string, oeffnen: (() => void) | undefined) {
    if (!oeffnen) return null;
    return (
      <button style={buttonStil} onClick={oeffnen}>
        <ArrowSquareOut size={iconGroessen.standard} weight="regular" aria-hidden="true" />
        <TextAnzeige text={text} />
      </button>
    );
  }

  const einzelImportFehlerAnzeige = einzelImportFehler?.auswahlIdentitaet === auswahlIdentitaet &&
    !!einzelImportFehler && (
      <TextAnzeige
        element="div"
        style={{
          ...textRollen.fehlertext,
          marginTop: -2,
          marginBottom: pxSkaliert(6, uiFaktor),
        }}
        text={einzelImportFehler.text}
      />
    );

  return (
    <>
      {!auswahl && (
        <TextAnzeige
          element="div"
          style={{ ...textRollen.standardtext, color: 'var(--text-sekundaer)' }}
          text={
            'Links eine Markierung oder einen Markierungsdatensatz auswählen, um Aktionen anzuzeigen.'
          }
        />
      )}

      {auswahl?.art === 'datensatz' && (
        <>
          <button
            style={buttonStil}
            disabled={laeuft || wirdGeladen || aktionsAbschlussOffen}
            onClick={() =>
              ausfuehren(async (meldungEmpfangen) => {
                setEinzelImportFehler(null);
                const [bericht] = await importFehlenderNormen(
                  [auswahl.gesetz],
                  undefined,
                  meldungEmpfangen,
                );
                if (!bericht?.erfolg) {
                  setEinzelImportFehler({
                    text: bericht?.fehler ?? 'Import fehlgeschlagen.',
                    auswahlIdentitaet,
                  });
                  return;
                }
                onErfolgreicherImport(auswahl.gesetz);
                return bericht.gespeichert === true;
              })
            }
          >
            <DownloadSimple size={iconGroessen.standard} weight="regular" aria-hidden="true" />
            <TextAnzeige text={'Import des Gesetzes aus dem Internet'} />
          </button>
          {einzelImportFehlerAnzeige}
          <button
            style={destruktiverStil ? { ...buttonStil, ...destruktiverStil } : buttonStil}
            disabled={laeuft || wirdGeladen || aktionsAbschlussOffen}
            onClick={() =>
              ausfuehren(async (meldungEmpfangen) => {
                const bestaetigt = await nativeBestaetigung(
                  `Alle Markierungen zu ${auswahl.gesetz.kurztitel} werden unwiderruflich gelöscht. Wirklich löschen?`,
                  {
                    title: 'Markierungen löschen',
                    kind: 'warning',
                    okLabel: 'Löschen',
                    cancelLabel: 'Abbrechen',
                  },
                );
                if (!bestaetigt) return;
                return loescheAuswahl(zuLoeschauftrag(auswahl), meldungEmpfangen);
              })
            }
          >
            <Trash size={iconGroessen.standard} weight="regular" aria-hidden="true" />
            <TextAnzeige text={'Markierungen löschen'} />
          </button>
        </>
      )}

      {auswahl?.art === 'nichtamtlicheTitelXmlFehlt' && (
        <button
          style={destruktiverStil ? { ...buttonStil, ...destruktiverStil } : buttonStil}
          disabled={laeuft || wirdGeladen || aktionsAbschlussOffen}
          onClick={() =>
            ausfuehren(async (meldungEmpfangen) => {
              if (
                await nativeBestaetigung(
                  `Alle Markierungen nichtamtlicher Titel des Gesetzes ${auswahl.gesetz.kurztitel} werden unwiderruflich gelöscht. Wirklich löschen?`,
                  {
                    title: 'Markierungen nichtamtlicher Titel löschen',
                    kind: 'warning',
                    okLabel: 'Löschen',
                    cancelLabel: 'Abbrechen',
                  },
                )
              ) {
                return loescheAuswahl(zuLoeschauftrag(auswahl), meldungEmpfangen);
              }
            })
          }
        >
          <Trash size={iconGroessen.standard} weight="regular" aria-hidden="true" />
          <TextAnzeige text={'Markierungen nichtamtlicher Titel löschen'} />
        </button>
      )}

      {auswahl?.art === 'zeile' && (
        <>
          {renderOeffnungsaktion('Ausgangsstelle öffnen', ausgangOeffnen)}
          {renderOeffnungsaktion('Zielnorm öffnen', zielOeffnen)}
          <button
            style={destruktiverStil ? { ...buttonStil, ...destruktiverStil } : buttonStil}
            disabled={laeuft || wirdGeladen || aktionsAbschlussOffen}
            onClick={() =>
              ausfuehren((meldungEmpfangen) =>
                loescheAuswahl(zuLoeschauftrag(auswahl), meldungEmpfangen),
              )
            }
          >
            <Trash size={iconGroessen.standard} weight="regular" aria-hidden="true" />
            <TextAnzeige text={'Markierung löschen'} />
          </button>

          {zeile?.zeilenart === 'pauschalerBezugUnpassend' && !!ausgangMoeglich && (
            <button
              style={buttonStil}
              disabled={laeuft || wirdGeladen || aktionsAbschlussOffen}
              onClick={() => verknuepfen('ausgang')}
            >
              <Link size={iconGroessen.standard} weight="regular" aria-hidden="true" />
              <TextAnzeige text={'Mit aktueller Norm verknüpfen'} />
            </button>
          )}

          {!!zeile?.zielgesetz && zeile.zeilenart === 'zielGesetzFehlt' && (
            <>
              <button
                style={buttonStil}
                disabled={laeuft || wirdGeladen || aktionsAbschlussOffen}
                onClick={() =>
                  ausfuehren(async (meldungEmpfangen) => {
                    setEinzelImportFehler(null);
                    const [bericht] = await importFehlenderNormen(
                      [zeile.zielgesetz!],
                      undefined,
                      meldungEmpfangen,
                    );
                    if (!bericht?.erfolg) {
                      setEinzelImportFehler({
                        text: bericht?.fehler ?? 'Import fehlgeschlagen.',
                        auswahlIdentitaet,
                      });
                    }
                    return bericht?.gespeichert === true;
                  })
                }
              >
                <DownloadSimple size={iconGroessen.standard} weight="regular" aria-hidden="true" />
                <TextAnzeige text={'Import aus dem Internet'} />
              </button>
              {einzelImportFehlerAnzeige}
            </>
          )}

          {!!zeile?.zielgesetz &&
            (zeile.zeilenart === 'zielNormUnpassend' ||
              zeile.zeilenart === 'zielNormFehlt' ||
              zeile.zeilenart === 'zielNormNichtEindeutig') &&
            !!zielAngebot &&
            renderZielAktionen()}
        </>
      )}
    </>
  );
}
