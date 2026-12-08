// OeffnenTrefferZeile.tsx
// Einzelne Ergebniszeile in OeffnenOverlay.tsx – ausgelagert, weil die
// Zeilen-Darstellung (Norm-Label, Gesetzeskurzbefehl-Kasten, Importindex-Quelle-Kasten) recht
// umfangreich ist und rein präsentational ist (keine eigene Such-/Import-
// Logik), daher unabhängig von OeffnenOverlay.tsx testbar/lesbar.

import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { TextAnzeige, TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import {
  type Gesetzeskurzbefehl,
  gesetzeskurzbefehlAlsText,
} from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import { IMPORTINDEX_QUELLE_TEXT, type SucheTreffer } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { usePlattform } from '@/hooks/utils/usePlattform';
import { tastenkuerzelAnzeige } from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
import { useIconGroessen, useTextRollen } from '@/hooks/stil/useTextRollen';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { Listenzeile } from '@/components/bedienbausteine/listenzeile/listenzeile.index';
import { badgePadding, pxSkaliert } from '@/lib/stil/paddingRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useRadiusRollen } from '@/hooks/stil/useRadiusRollen';

/** Darstellung eines Suchtreffers; Auswahl, Import und Navigation steuert der Aufrufer. */
export interface TrefferZeileProps {
  idx: number;
  treffer: SucheTreffer;
  markiert: boolean;
  /** Zeigt die laufende Übernahme dieses Importangebots in derselben Zeile an. */
  wirdImportiert?: boolean;
  /** Zweite Zeile mit einem Hinweis zur laufenden Öffnung, etwa beim Warten auf eine Sperre. */
  hinweis?: string;
  /** Zweite Zeile mit dem Fehler der Öffnung dieses Treffers. */
  fehler?: string;
  /** Bereits aufgelöste Norm-Bezeichnung (nur bei installierten Treffern möglich). */
  zielnorm?: string;
  /** Gesetzt bei Zwei-Zahlen-Suche (z.B. „229 3") – zeigt den Artikel-Kontext an. */
  artikelNummer?: string;
  /** Benutzerdefiniertes Gesetzeskurzbefehl für dieses Gesetz (nur bei reiner Gesetzeseingabe). */
  kurzbefehl?: Gesetzeskurzbefehl | null;
  /** Meldet Aktivierung der Zeile; führt selbst weder Import noch Navigation aus. */
  onClick: () => void;
  /** Wird nur bei tatsächlicher Mausbewegung über der Zeile ausgelöst (nicht bei „stillstehendem" Hover). */
  onMausBewegung?: () => void;
}

/** Kleiner Hinweis-Kasten, der zeigt, von welcher Quelle ein Importindex-Treffer
 *  bei Auswahl importiert wird (Bund/BW) – optisch wie der Gesetzeskurzbefehl-Kasten. */
function QuelleKasten({ treffer }: { treffer: Extract<SucheTreffer, { art: 'index' }> }) {
  const quelle =
    treffer.quelle === NORMGEBER_EU && treffer.eintrag.abrufkennung.toLowerCase().endsWith('.xml')
      ? 'vorinstalliert'
      : IMPORTINDEX_QUELLE_TEXT[treffer.quelle];
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const radiusRollen = useRadiusRollen();
  return (
    <TextAttributElement
      element="kbd"
      title={`Wird bei Auswahl von ${quelle} importiert`}
      style={{
        ...textRollen.mikrotext,
        padding: badgePadding(uiFaktor),
        borderRadius: radiusRollen.klein,
        border: '1px solid var(--rahmen)',
        background: 'var(--bg-leiste)',
        fontFamily: 'inherit',
        lineHeight: '16px',
        flexShrink: 0,
        whiteSpace: 'nowrap',
      }}
    >
      <TextAnzeige text={`↓ ${quelle}`} />
    </TextAttributElement>
  );
}

export function TrefferZeile({
  idx,
  treffer,
  markiert,
  wirdImportiert,
  hinweis,
  fehler,
  zielnorm,
  artikelNummer,
  kurzbefehl,
  onClick,
  onMausBewegung,
}: TrefferZeileProps) {
  const textRollen = useTextRollen();
  const iconGroessen = useIconGroessen();
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  const radiusRollen = useRadiusRollen();
  // Weder textRollen.standardtext (13px) noch -Betont treffen hier exakt –
  // Norm-/Gesetzesbezeichnung in der Trefferzeile ist bewusst 14px. Einmal
  // berechnet, an den zwei Stellen unten verwendet (vorher zweimal einzeln
  // berechnet).
  const bezeichnungGroesse = Math.round(14 * uiFaktor);
  const { istMac } = usePlattform();
  const kurztitel =
    treffer.gefundenUeber ??
    (treffer.art === 'installiert'
      ? treffer.gesetzesreferenz.kurztitel
      : treffer.eintrag.kurztitel);
  const langtitel = treffer.art === 'installiert' ? treffer.langtitel : treffer.eintrag.langtitel;
  // Importangebote zeigen nie eine Normnummer: Ihre Normen sind vor dem Import unbekannt.
  const mobil = useStilPlattformart() === 'mobile';
  const kuerzungBeiUeberbreite = mobil
    ? {
        minWidth: 0,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }
    : {};
  const normLabel = treffer.art === 'installiert' ? zielnorm : undefined;

  return (
    <Listenzeile
      data-idx={idx}
      markiert={markiert}
      aktuell={mobil && markiert}
      fokussierbar={mobil}
      onClick={onClick}
      onMouseMove={onMausBewegung}
      onKeyDown={
        mobil
          ? (event) => {
              if (
                event.isDefaultPrevented() ||
                event.nativeEvent.isComposing ||
                event.metaKey ||
                event.ctrlKey ||
                event.altKey ||
                event.shiftKey
              )
                return;
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              if (!event.repeat) onClick();
            }
          : undefined
      }
    >
      <>
        {/* Text */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              ...(mobil
                ? {
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: abstandRollen.kompakt,
                    overflow: 'hidden',
                  }
                : {}),
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: abstandRollen.kompakt,
                flexWrap: 'nowrap',
                flexShrink: mobil ? 0 : undefined,
                maxWidth: mobil ? '100%' : undefined,
              }}
            >
              {normLabel ? (
                <>
                  {artikelNummer && (
                    <span
                      style={{
                        ...textRollen.standardtextBetont,
                        whiteSpace: 'nowrap',
                        ...kuerzungBeiUeberbreite,
                      }}
                    >
                      <TextAnzeige text={`Art. ${artikelNummer}`} />
                    </span>
                  )}
                  <span
                    style={{
                      ...(artikelNummer
                        ? { ...textRollen.standardtext, color: 'var(--text-sekundaer)' }
                        : textRollen.standardtextBetont),
                      fontSize: bezeichnungGroesse,
                      whiteSpace: 'nowrap',
                      ...kuerzungBeiUeberbreite,
                    }}
                  >
                    <TextAnzeige text={normLabel} />
                  </span>
                  <span
                    style={{
                      ...textRollen.standardtextBetont,
                      color: 'var(--text-sekundaer)',
                      fontSize: bezeichnungGroesse,
                      whiteSpace: 'nowrap',
                      ...kuerzungBeiUeberbreite,
                    }}
                  >
                    <TextAnzeige text={kurztitel} />
                  </span>
                  {treffer.art === 'index' && <QuelleKasten treffer={treffer} />}
                </>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: pxSkaliert(7, uiFaktor),
                    minWidth: 0,
                  }}
                >
                  <span
                    style={{
                      ...textRollen.standardtextBetont,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    <TextAnzeige text={kurztitel} />
                  </span>
                  {!!kurzbefehl && (
                    <kbd
                      style={{
                        ...textRollen.mikrotext,
                        padding: badgePadding(uiFaktor),
                        borderRadius: radiusRollen.klein,
                        border: '1px solid var(--rahmen)',
                        background: 'var(--bg-leiste)',
                        fontFamily: 'inherit',
                        lineHeight: '16px',
                        flexShrink: 0,
                      }}
                    >
                      <TextAnzeige text={gesetzeskurzbefehlAlsText(kurzbefehl)} />
                    </kbd>
                  )}
                  {treffer.art === 'index' && <QuelleKasten treffer={treffer} />}
                </div>
              )}
            </div>
            {!!langtitel && (
              <div
                style={{
                  ...textRollen.hinweistext,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  lineHeight: 1.4,
                  marginTop: mobil ? 0 : pxSkaliert(1, uiFaktor),
                  minWidth: mobil ? 0 : undefined,
                }}
              >
                <TextAnzeige text={langtitel} />
              </div>
            )}
          </div>
          {(!!fehler || !!hinweis) && (
            <div
              style={{
                ...(fehler ? textRollen.fehlertext : textRollen.hinweistext),
                lineHeight: 1.4,
                marginTop: pxSkaliert(1, uiFaktor),
              }}
            >
              <TextAnzeige text={fehler ?? hinweis ?? ''} />
            </div>
          )}
        </div>

        {wirdImportiert && (
          <TextAttributElement
            element="span"
            className="banner-ladeindikator"
            role="progressbar"
            aria-label="Gesetz wird importiert"
            style={{
              width: iconGroessen.standard,
              height: iconGroessen.standard,
              flexShrink: 0,
              border: '2px solid',
              borderColor: 'var(--akzent)',
              borderRightColor: 'transparent',
              borderRadius: '50%',
            }}
          />
        )}

        {/* Hinweis beim markierten Eintrag (⌘↩ auf Mac, Strg+Enter sonst) */}
        {markiert && !mobil && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: pxSkaliert(3, uiFaktor),
              flexShrink: 0,
              marginLeft: pxSkaliert(8, uiFaktor),
            }}
          >
            <span
              style={{
                ...textRollen.hinweistext,
                fontFamily: 'var(--schrift)',
                lineHeight: 1,
              }}
            >
              <TextAnzeige text={tastenkuerzelAnzeige('oeffnen-neuer-tab', istMac)} />
            </span>
            <span style={{ ...textRollen.hinweistext }}>
              <TextAnzeige text="neuer Tab" />
            </span>
          </div>
        )}
      </>
    </Listenzeile>
  );
}
