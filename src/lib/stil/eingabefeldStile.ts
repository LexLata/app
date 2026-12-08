// eingabefeldStile.ts
//
// Gemeinsamer Grundstil echter Eingabe-Elemente (input, textarea, select) –
// keine eigene Rollenfamilie, sondern der zuvor an mehreren Stellen
// wiederholte Rahmen (var(--rahmen)), Hintergrund (var(--bg-eingabe)),
// Standardradius und Innenabstand. Getrennt nach Elementart, weil sich
// Padding, Textrolle und Wachstum tatsächlich unterscheiden:
//   suchfeld   einzeiliges umrandetes Suchfeld in Listenoverlays
//              (Gesetzesübersicht, Aktualisieren, mobiles Öffnen)
//   mehrzeilig Textarea; Textrolle, Zeilenhöhe und Auto-Wachsen bestimmt der
//              Aufrufer (FensterEingabeFeld)
//   auswahl    natives <select> (EinstellungenSelect)
//   rahmenlos  Suchkopf ohne eigenen Rahmen (SuchleisteKopf); Schriftgröße
//              bleibt dessen eigene Darstellungsgröße
// Plattformart 'mobile': umrandete Felder erhalten die gemeinsame
// Mindestbedienfläche als minHeight (wachsen darüber hinaus) und behalten den
// globalen Fokusring. Desktop bleibt unverändert (keine Mindesthöhe; die
// Suchfelder unterdrücken wie bisher den Fokusring).
import type { Properties } from 'csstype';
import type { Plattformart } from '@/lib/plattform/plattformart';
import type { TextRolle } from '@/lib/stil/textRollen';
import type { RadiusRollen } from '@/lib/stil/radiusRollen';
import { mindestBedienflaeche } from '@/lib/stil/bedienflaeche';
import { dropdownPadding, eingabefeldPadding, pxSkaliert } from '@/lib/stil/paddingRollen';

// Gleicher Typ wie React-`CSSProperties`; Werte bleiben direkt an `style` übergebbar.
type CSSProperties = Properties<string | number>;

export function erzeugeEingabefeldStile(
  faktor: number,
  plattformart: Plattformart,
  textRollen: Record<TextRolle, CSSProperties>,
  radiusRollen: RadiusRollen,
) {
  const mobil = plattformart === 'mobile';
  const rahmen: CSSProperties = {
    border: '1px solid var(--rahmen)',
    background: 'var(--bg-eingabe)',
    borderRadius: radiusRollen.standard,
    boxSizing: 'border-box',
    ...(mobil ? { minHeight: mindestBedienflaeche(faktor) } : {}),
  };

  function suchfeld(): CSSProperties {
    return {
      // Mobile: Eingabetext (16 bei Normal) statt Standardtext – Suchbegriffe sind
      // dort der Hauptinhalt der Ansicht, und WebKit vergrößert die Seite beim
      // Fokus nativer Eingabefelder unter 16 px.
      ...(mobil ? textRollen.eingabetext : textRollen.standardtext),
      ...rahmen,
      width: '100%',
      padding: eingabefeldPadding(faktor),
      ...(mobil ? {} : { outline: 'none' }),
    };
  }

  /** mindesthoeheRoh: aufruferspezifische Mindesthöhe bei UI-Größe Normal;
   *  auf Mobile nie unter der Mindestbedienfläche. */
  function mehrzeilig(mindesthoeheRoh: number): CSSProperties {
    const mindesthoehe = pxSkaliert(mindesthoeheRoh, faktor);
    return {
      ...rahmen,
      padding: eingabefeldPadding(faktor),
      resize: 'none',
      overflow: 'hidden',
      minHeight: mobil ? Math.max(mindesthoehe, mindestBedienflaeche(faktor)) : mindesthoehe,
    };
  }

  function auswahl(deaktiviert = false): CSSProperties {
    return {
      ...textRollen.standardtext,
      ...rahmen,
      padding: dropdownPadding(faktor),
      cursor: deaktiviert ? 'default' : 'pointer',
    };
  }

  function rahmenlos(): CSSProperties {
    return { background: 'none', border: 'none', padding: 0, outline: 'none' };
  }

  return { suchfeld, mehrzeilig, auswahl, rahmenlos };
}

export type EingabefeldStile = ReturnType<typeof erzeugeEingabefeldStile>;
