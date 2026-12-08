// Redaktionelle Kürzelübersicht mit gemeinsamen Katalogbelegungen und optionaler mobiler Freigabe.
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import {
  tastenkuerzelAnzeige,
  tastenkuerzelKatalog,
} from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';

type UebersichtsZeile = string | { ids: string[]; bezeichnung: string };
type AngezeigteZeile = { ids: string[]; bezeichnung: string };
// Hier stehen nur Auswahl und Zusammenfassung, keine eigenen Tastenbelegungen.
const ABSCHNITTE: { titel: string; zeilen: UebersichtsZeile[] }[] = [
  {
    titel: 'Fenster & Tabs',
    zeilen: [
      'neues-fenster',
      'neuer-tab',
      'letzter-tab',
      'schliessen-tab',
      'fenster-schliessen',
      'einstellungen',
      'tab-position',
      { ids: ['tab-naechster', 'tab-vorheriger'], bezeichnung: 'Nächster / vorheriger Tab' },
    ],
  },
  {
    titel: 'Gesetze & Suche',
    zeilen: [
      'oeffnen',
      'oeffnen-vorbelegt',
      'gesetzesuebersicht',
      'volltext-suche',
      'volltext-alle',
      'verlauf-anzeigen',
      'gesetz-info',
      'gesetzesschrift-vergroessern',
      'gesetzesschrift-verkleinern',
      'gesetzesschrift-zuruecksetzen',
      'dateien-importieren',
      'gesetze-aktualisieren',
      'export',
    ],
  },
  {
    titel: 'Lesezeichen & Favoriten',
    zeilen: [
      'lesezeichen-speichern',
      'alle-lesezeichen-entfernen',
      'lesezeichen-1-10',
      'lesezeichen-11-20',
      'favorit-speichern',
      'favoriten-1-26',
      'favoriten-27-52',
      'favoriten-53-78',
    ],
  },
  {
    titel: 'Markieren',
    zeilen: [
      'unterstreichen',
      'hervorheben',
      'verweismarkierung',
      'kommentar',
      'markierung-rueckgaengig',
      'markierung-wiederholen',
    ],
  },
  {
    titel: 'Pfeiltasten',
    zeilen: [
      { ids: ['verlauf-vor', 'verlauf-zurueck'], bezeichnung: 'Im Verlauf vorwärts / zurück' },
      {
        ids: ['element-naechstes', 'element-vorheriges'],
        bezeichnung: 'Zum nächsten / vorherigen Element',
      },
      {
        ids: ['ueberschrift-naechste', 'ueberschrift-vorherige'],
        bezeichnung: 'Zur nächsten / vorherigen Überschrift',
      },
      {
        ids: ['klappstufe-aufklappen', 'klappstufe-zuklappen'],
        bezeichnung: 'Klappstufe des Gesetzes aufklappen / zuklappen',
      },
      'elternelement',
      'elternelement-einklappen',
      'element-aufklappen',
      'element-einzeln-aufklappen',
    ],
  },
];

// Die mobile Hilfe verwendet die dortigen Aktionsbezeichnungen.
const MOBILE_BEZEICHNUNGEN: Readonly<Record<string, string | undefined>> = {
  export: 'Export',
  'volltext-suche': 'Volltextsuche',
  'alle-lesezeichen-entfernen': 'Alle Lesezeichen löschen',
};

function beschrifteKuerzel(id: string, mobil: boolean) {
  const mobileBezeichnung = mobil ? MOBILE_BEZEICHNUNGEN[id] : undefined;
  if (mobileBezeichnung) return mobileBezeichnung;
  if (id === 'verlauf-vor') return 'Im Verlauf vorwärts';
  if (id === 'verlauf-zurueck') return 'Im Verlauf zurück';
  const eintrag = tastenkuerzelKatalog.find((eintrag) => eintrag.id === id);
  if (!eintrag) throw new Error(`Unbekanntes Tastenkürzel in der Übersicht: ${id}`);
  return eintrag.bezeichnung;
}

export function TastenkuerzelUebersicht({
  macModifikator,
  mobileFreigabe,
  zeigeSeitenleistenHinweis = false,
}: {
  macModifikator: boolean;
  mobileFreigabe?: readonly string[];
  zeigeSeitenleistenHinweis?: boolean;
}) {
  const textRollen = useTextRollen();
  const abstand = useAbstandRollen();
  const mobil = mobileFreigabe !== undefined;
  const abschnitte: { titel: string; zeilen: AngezeigteZeile[] }[] = [
    ...ABSCHNITTE,
    ...(mobil
      ? [
          {
            titel: 'Gesetze verwalten',
            zeilen: [
              'gesetzesuebersicht-vorherige',
              'gesetzesuebersicht-naechste',
              'gesetzesuebersicht-oeffnen',
            ],
          },
        ]
      : []),
  ]
    .map(({ titel, zeilen }) => ({
      titel,
      zeilen: zeilen.flatMap((zeile) => {
        const ids = typeof zeile === 'string' ? [zeile] : zeile.ids;
        const freigegebeneIds = ids.filter((id) => !mobileFreigabe || mobileFreigabe.includes(id));
        const ersteId = freigegebeneIds[0];
        if (!ersteId) return [];
        const bezeichnung =
          typeof zeile !== 'string' && ids.length === freigegebeneIds.length
            ? zeile.bezeichnung
            : beschrifteKuerzel(ersteId, mobil);
        return [{ ids: freigegebeneIds, bezeichnung }];
      }),
    }))
    .filter((abschnitt) => abschnitt.zeilen.length > 0);
  return (
    <>
      {abschnitte.map(({ titel, zeilen: abschnittsZeilen }, index) => {
        const zeilen: AngezeigteZeile[] = abschnittsZeilen;
        return (
          <section
            key={titel}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: abstand.gross,
              ...(index > 0
                ? { borderTop: '1px solid var(--rahmen)', paddingTop: abstand.gross }
                : {}),
            }}
          >
            <TextAnzeige
              element="h2"
              text={titel}
              style={{ ...textRollen.abschnittsUeberschrift, margin: 0 }}
            />
            {titel === 'Lesezeichen & Favoriten' && zeigeSeitenleistenHinweis && !mobil ? (
              <TextAnzeige
                element="p"
                text="Die Kürzel zum Öffnen von Lesezeichen und Favoriten sind nur wirksam, wenn in den Einstellungen „Tastenkürzel in Seitenleisten aktivieren“ gesetzt ist."
                style={{ ...textRollen.hinweistext, margin: 0 }}
              />
            ) : null}
            <div style={{ display: 'flex', flexDirection: 'column', gap: abstand.standard }}>
              {zeilen.map(({ ids, bezeichnung }) => {
                return (
                  <div
                    key={ids[0]}
                    data-tastenkuerzel-ids={ids.join(' ')}
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: abstand.standard,
                      justifyContent: 'space-between',
                      ...(mobil ? { flexWrap: 'wrap' } : {}),
                    }}
                  >
                    <TextAnzeige text={bezeichnung} style={textRollen.standardtext} />
                    <kbd
                      style={{
                        ...textRollen.standardtext,
                        fontFamily: 'var(--schrift)',
                        ...(mobil
                          ? { overflowWrap: 'anywhere', minWidth: 0 }
                          : { whiteSpace: 'nowrap', flexShrink: 0 }),
                      }}
                    >
                      <TextAnzeige
                        text={ids.map((id) => tastenkuerzelAnzeige(id, macModifikator)).join(' / ')}
                      />
                    </kbd>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
      {!mobil && (
        <TextAnzeige
          element="p"
          text="Gesetzeskurzbefehle können Sie unter „Gesetze verwalten“ festlegen."
          style={{ ...textRollen.hinweistext, margin: 0 }}
        />
      )}
    </>
  );
}
