// Gemeinsame gespeicherte Konfliktliste mit Lade-, Prüf- und Leerzuständen.
import type { ReactElement } from 'react';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { KonfliktDetailErgebnis } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { hinweisboxPadding } from '@/lib/stil/paddingRollen';
import { GesetzZeile } from './KonfliktListe';
import { ergaenzeKonfliktDetail, type Auswahl } from './MarkierungskonfliktFenster.helpers';
import type { useKonfliktansicht } from './useKonfliktansicht';

export function Konfliktlisteninhalt({
  ansicht,
  konfliktDetail = null,
  onAuswaehlen = ansicht.waehleAus,
  mobil = false,
}: {
  ansicht: ReturnType<typeof useKonfliktansicht>;
  konfliktDetail?: KonfliktDetailErgebnis | null;
  onAuswaehlen?: (auswahl: Auswahl | null) => void;
  mobil?: boolean;
}) {
  const { gesetze, aufgeklappt, onAufgeklapptAendern, ausgewaehlt } = ansicht;
  const gesetzZeilen: ReactElement[] = (gesetze ?? []).map((g) => (
    <GesetzZeile
      key={gesetzesreferenzSchluessel(g.gesetz)}
      gesetz={ergaenzeKonfliktDetail(g, konfliktDetail)}
      aufgeklappt={aufgeklappt.has(gesetzesreferenzSchluessel(g.gesetz))}
      onAufgeklapptAendern={onAufgeklapptAendern}
      ausgewaehlt={ausgewaehlt}
      onAuswaehlen={onAuswaehlen}
      mobil={mobil}
    />
  ));
  return (
    <>
      <KonfliktbestandMeldungen ansicht={ansicht} zeigeLeerstand />
      {gesetzZeilen}
    </>
  );
}

export function KonfliktbestandMeldungen({
  ansicht,
  zeigeLeerstand = false,
}: {
  ansicht: ReturnType<typeof useKonfliktansicht>;
  zeigeLeerstand?: boolean;
}) {
  const uiFaktor = useUiSkalierungsFaktor();
  const textRollen = useTextRollen();
  const { gesetze, pruefstatus, ladeFehler, ladeFehlerText, aktionsAbschlussOffen } = ansicht;
  return (
    <>
      {ladeFehler ? (
        <div style={{ ...textRollen.fehlertext, padding: hinweisboxPadding(uiFaktor) }}>
          <TextAnzeige
            text={
              ladeFehlerText ??
              'Die Markierungskonflikte konnten nicht geladen werden. Bitte alle Markierungen erneut prüfen.'
            }
          />
        </div>
      ) : null}
      {gesetze === null && !ladeFehler ? (
        <div
          style={{
            padding: hinweisboxPadding(uiFaktor),
            ...textRollen.standardtext,
            color: 'var(--text-sekundaer)',
          }}
        >
          <TextAnzeige text="Wird geladen …" />
        </div>
      ) : null}
      {pruefstatus === 'ausstehend' ? (
        <div
          style={{
            ...textRollen.standardtext,
            color: 'var(--text-sekundaer)',
            padding: hinweisboxPadding(uiFaktor),
          }}
        >
          <TextAnzeige text="Die Prüfung steht noch aus. Vorhandene Befunde können überholt sein." />
        </div>
      ) : null}
      {pruefstatus === 'fehlgeschlagen' ? (
        <div style={{ ...textRollen.fehlertext, padding: hinweisboxPadding(uiFaktor) }}>
          <TextAnzeige text="Die Prüfung ist fehlgeschlagen. Vorhandene Befunde können überholt sein. Bitte alle Markierungen erneut prüfen." />
        </div>
      ) : null}
      {aktionsAbschlussOffen ? (
        <div style={{ ...textRollen.fehlertext, padding: hinweisboxPadding(uiFaktor) }}>
          <TextAnzeige text="Es ist unklar, ob die Prüfung nach der Aktion erfolgreich abgeschlossen wurde. Vorhandene Befunde können überholt sein. Bitte alle Markierungen erneut prüfen." />
        </div>
      ) : null}
      {zeigeLeerstand &&
      !aktionsAbschlussOffen &&
      pruefstatus === 'aktuell' &&
      gesetze?.length === 0 ? (
        <div
          style={{
            padding: hinweisboxPadding(uiFaktor),
            ...textRollen.leererZustandText,
          }}
        >
          <TextAnzeige text="Keine Markierungskonflikte vorhanden." />
        </div>
      ) : null}
    </>
  );
}
