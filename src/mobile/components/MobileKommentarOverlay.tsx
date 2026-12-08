// Mobile Hülle für Kommentarformular und fachliche Schließentscheidung.
import { useRef } from 'react';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import {
  KommentarFormularInhalt,
  ergaenzeMarkierungsHinweise,
  useKommentarformular,
  type KommentarAbschlussStand,
} from '@/components/markierungsformulare/markierungsformulare.index';
import { useMehrzeiligeLexLataTastatur } from '@/mobile/useMehrzeiligeLexLataTastatur';
import { LexLataTastatur } from './tastatur/LexLataTastatur';
import { useMarkierungsOverlaySchliessen } from './useMarkierungsOverlaySchliessen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { Markierungsaktionen } from '@/hooks/markierungen/aktionskern/aktionskern.index';
import { zeigeMeldungenNachZustaendigkeit } from '@/lib/banner/banner.index';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import {
  speichereKommentar,
  type KommentarAnfrage,
} from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import { useOverlayEbene } from '@/mobile/overlay/stapel/overlayEbene';

function hinweiseAnzeigen(
  meldungen: AktionsMeldung[],
  _oeffner: string,
  stand: KommentarAbschlussStand = false,
) {
  const ersterSatz =
    stand === 'gespeichert'
      ? 'Der Kommentar wurde gespeichert.'
      : stand === 'unveraendert'
        ? 'Der Kommentar ist unverändert.'
        : 'Eine Quelldatei wurde geändert.';
  zeigeMeldungenNachZustaendigkeit(
    ergaenzeMarkierungsHinweise(meldungen, ersterSatz, !!stand, 'mobile'),
  );
  return Promise.resolve();
}

interface MobileKommentarOverlayProps {
  anfrage: KommentarAnfrage;
  ladeGesetz: GesetzLader;
  lexLataTastatur: boolean;
  uebernimmBestaetigteAktion: Markierungsaktionen['uebernimmBestaetigteAktion'];
}

export function MobileKommentarOverlay({
  anfrage,
  lexLataTastatur,
  ladeGesetz,
  uebernimmBestaetigteAktion,
}: MobileKommentarOverlayProps) {
  const { ebene, aktiv } = useOverlayEbene();
  const buttonRollen = useButtonRollen();
  const abstand = useAbstandRollen();
  const schliessvorgangRef = useRef(false);
  const formular = useKommentarformular({
    mitKonfliktfenster: false,
    kontext: anfrage,
    ladeGesetz,
    speichernMitHistorie: (kontext, lader, text, textbezug, signal, melden) =>
      speichereKommentar(
        { ...kontext, uebernimmBestaetigteAktion },
        lader,
        text,
        textbezug,
        signal,
        melden,
      ),
    hinweiseAnzeigen,
  });
  const { entscheideSchliessen, schliessvorgangAktiv } = useMarkierungsOverlaySchliessen(
    {
      ...formular,
      fehlerAnzeigen: formular.setFehler,
      speichernBeimSchliessen: async () =>
        formular.speichern(true, () => Promise.resolve(false), true),
    },
    schliessvorgangRef,
  );

  const inhalt = formular.formularinhalt(() => schliessvorgangRef.current, schliessvorgangAktiv);
  const tastatur = useMehrzeiligeLexLataTastatur({
    aktiv: aktiv && lexLataTastatur,
    textareaRef: inhalt.kommentarTextRef,
    onWertAendern: inhalt.onKommentarTextChange,
  });
  if (!ebene) throw new Error('Das Kommentaroverlay benötigt eine Overlay-Ebene.');
  const deaktiviert = !aktiv || inhalt.laeuft || !inhalt.kommentarText.trim();
  return (
    <MobileOverlayRahmen
      titel="Kommentar"
      entscheideSchliessen={entscheideSchliessen}
      bildschirmtastatur={
        tastatur.sichtbar ? (
          <LexLataTastatur
            fertigIstZeilenumbruch
            onTaste={tastatur.bearbeite}
            onLoeschen={() => tastatur.bearbeite(null)}
            onFertig={() => tastatur.bearbeite('\n')}
          />
        ) : undefined
      }
      kopfAktionen={
        <button
          type="button"
          disabled={deaktiviert}
          style={buttonRollen.primaerKompakt(deaktiviert)}
          onClick={() => {
            if (!aktiv) return;
            void formular.speichern(
              false,
              () => ebene.steuerung.schliesseOberste(ebene.id),
              schliessvorgangRef.current,
            );
          }}
        >
          <TextAnzeige text={inhalt.gespeichert ? 'Schließen' : 'Speichern'} />
        </button>
      }
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: abstand.gross,
          padding: abstand.standard,
          paddingBottom: tastatur.sichtbar
            ? abstand.standard
            : `calc(${abstand.standard}px + env(safe-area-inset-bottom, 0px))`,
        }}
      >
        <KommentarFormularInhalt
          inhalt={inhalt}
          eingabeBedienung={tastatur.eingabeProps}
          kontext={anfrage}
          automatischFokussieren={aktiv && !anfrage.bearbeiten}
          mobil
        />
      </div>
    </MobileOverlayRahmen>
  );
}
