// MobileEinstellungenOverlay.tsx
// Vollbildoverlay (gemeinsamer MobileOverlayRahmen) für die mobilen Einstellungen:
// fester Kopf „Einstellungen“, darunter ein Scrollbereich mit den gemeinsamen
// Kategorien (einstellungsinhalte) in mobiler Ausprägung: ohne App-Update-Suche,
// mit Gesetzestext-Vorschau, mobiler Seitenleiste und Tastatur.
// Das Zurücksetzen wird nach nativer Bestätigung nur vorgemerkt: Standards sind
// sofort im Overlay sichtbar, ausgeführt wird es beim freigegebenen Schließen.
// Solange es dabei asynchron läuft, ist der Inhalt nicht bedienbar; Schließen
// und Zurück sperrt der laufende Schließvorgang selbst.
// Alle Controls bearbeiten den gemeinsamen Bearbeitungszustand mit Übernahme beim
// Schließen (useEinstellungsbearbeitung);
// UI-Größe, Farbschema und Farbwahlen wirken sofort nur innerhalb des Overlays
// einschließlich Kopf (LokaleUiGroesse, LokalerFarbbereich). Erst der
// freigegebene Schließvorgang übernimmt die Änderungen gebündelt für die übrige App.
// Stil aus den gemeinsamen Rollen und Einstellungsbausteinen; Gesetzestext-
// Schriftgröße und -ränder bleiben unabhängig von der UI-Größe.

import { LokaleUiGroesse } from '@/hooks/einstellungen/UiGroesseProvider';
import { LokalerFarbbereich } from '@/mobile/components/LokalerFarbbereich';
import type { MobileGeraeteklasse } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import { Einstellungskategorien } from '@/components/einstellungsinhalte/einstellungsinhalte.index';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { overlayAussenPadding } from '@/lib/stil/paddingRollen';
import { tastaturModusWahl, wirksamerTastaturModus } from '@/mobile/mobileTastaturModus';
import {
  useEinstellungsbearbeitung,
  type Einstellungsbearbeitung,
} from '@/hooks/einstellungen/useEinstellungsbearbeitung';

interface MobileEinstellungenOverlayProps {
  /** Für den wirksamen Tastaturmodus ohne ausdrückliche Wahl. */
  geraeteklasse: MobileGeraeteklasse | null;
}

export function MobileEinstellungenOverlay({ geraeteklasse }: MobileEinstellungenOverlayProps) {
  const bearbeitung = useEinstellungsbearbeitung('beimSchliessen');
  const { werte } = bearbeitung;
  return (
    <LokalerFarbbereich
      farbschema={werte.farbschema}
      appAkzentfarbe={werte.appAkzentfarbe}
      gesetzestextAkzentfarbe={werte.gesetzestextAkzentfarbe}
      markierungsfarbe={werte.markierungsfarbe}
    >
      <LokaleUiGroesse uiGroesse={werte.uiGroesse}>
        <Einstellungsinhalt bearbeitung={bearbeitung} geraeteklasse={geraeteklasse} />
      </LokaleUiGroesse>
    </LokalerFarbbereich>
  );
}

// Innerhalb der lokalen UI-Größe, damit Rollen, Rahmen und Kopf sie verwenden.
function Einstellungsinhalt({
  bearbeitung,
  geraeteklasse,
}: MobileEinstellungenOverlayProps & {
  bearbeitung: Einstellungsbearbeitung;
}) {
  const { werte, aendere } = bearbeitung;
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const textRollen = useTextRollen();
  return (
    <MobileOverlayRahmen
      titel="Einstellungen"
      abschliessen={bearbeitung.abschliessen}
      gesperrt={bearbeitung.rueckfrageOffen}
    >
      <div
        // Während das Zurücksetzen beim Schließen läuft, keine Eingaben, die es verwerfen würde.
        inert={bearbeitung.zuruecksetzenLaeuft}
        style={{
          padding: overlayAussenPadding(uiFaktor, plattformart),
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {bearbeitung.fehler ? (
          <TextAnzeige
            element="div"
            role="alert"
            style={textRollen.fehlertext}
            text={bearbeitung.fehler}
          />
        ) : null}
        <Einstellungskategorien
          bearbeitung={bearbeitung}
          idPraefix="mobile-einstellungen-"
          plattform={{
            art: 'mobile',
            tastaturModus: wirksamerTastaturModus(werte.tastaturModus, geraeteklasse),
            onTastaturModusAendern: (wert) =>
              aendere('tastaturModus', tastaturModusWahl(wert, geraeteklasse)),
          }}
        />
      </div>
    </MobileOverlayRahmen>
  );
}
