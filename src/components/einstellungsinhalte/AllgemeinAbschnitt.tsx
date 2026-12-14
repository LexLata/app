// AllgemeinAbschnitt.tsx
// Einstellungen-Kategorie "Allgemein": Farbschema (System/Hell/Dunkel,
// vormals als "Erscheinungsbild" bezeichnet – umbenannt bei der
// Einstellungen-Umstrukturierung), App-Akzentfarbe (siehe
// useAppAkzentfarbe.ts) und Größe der Bedienelemente (vormals Teil von
// UiGroesseAbschnitt.tsx, das mit dieser Umstrukturierung entfällt – die
// zweite darin enthaltene Option "Größe der Kontextleiste" ist jetzt Teil
// von GesetzestextAbschnitt.tsx, da sie sich auf das Gesetzestext-UI
// bezieht statt auf allgemeine Bedienelemente).
//
// Gemeinsam für Desktop-Einstellungsfenster und mobile Einstellungen; die Hüllen
// binden die Werte über useEinstellungsbearbeitung (Desktop sofort, Mobile beim Schließen).
// Nur der Desktop übergibt `appUpdates` für die zuständigkeitsabhängige Anzeige.
//
// Zeilen nutzen EinstellungenZeile.tsx (siehe dort – Vereinheitlichung der
// Zeilenhöhe/-abstände, vormals hier per lokal dupliziertem Wrapper-Div).

import { AppUpdateOption } from './AppUpdateOption';
import type { AppUpdateZustaendigkeitMeldung } from '@/lib/domain/app/appUpdate';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import type { Farbschema, Farbwahl } from '@/lib/einstellungen/einstellungen.index';
import {
  UI_GROESSE_BEZEICHNUNG,
  UI_GROESSEN,
  type UiGroesse,
} from '@/hooks/einstellungen/useUiGroesse';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import {
  FarbAuswahlDropdown,
  EinstellungenZeile,
  EinstellungenSelect,
} from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';

const FARBSCHEMA_OPTIONEN: { wert: Farbschema; label: string }[] = [
  { wert: 'system', label: 'Wie System' },
  { wert: 'hell', label: 'Hell' },
  { wert: 'dunkel', label: 'Dunkel' },
];

interface AllgemeinAbschnittProps {
  farbschema: Farbschema;
  onFarbschemaAendern: (wert: Farbschema) => void;
  appAkzentfarbe: Farbwahl;
  onAppAkzentfarbeAendern: (wert: Farbwahl) => void;
  uiGroesse: UiGroesse;
  onUiGroesseAendern: (wert: UiGroesse) => void;
  /** Nur Desktop: automatische Suche nach App-Updates (Mobile: App-Stores). */
  appUpdates?: AppUpdatesOption;
}

interface AppUpdatesOption {
  zustaendigkeit: AppUpdateZustaendigkeitMeldung | null;
  automatischSuchen: boolean;
  onAendern: (wert: boolean) => void;
}

export function AllgemeinAbschnitt({
  farbschema,
  onFarbschemaAendern,
  appAkzentfarbe,
  onAppAkzentfarbeAendern,
  uiGroesse,
  onUiGroesseAendern,
  appUpdates,
}: AllgemeinAbschnittProps) {
  const textRollen = useTextRollen();
  return (
    <>
      <EinstellungenZeile
        marginTop={0}
        label={
          <TextAnzeige
            element="label"
            htmlFor="farbschema-select"
            style={{ ...textRollen.standardtext }}
            text="Farbschema"
          />
        }
      >
        <EinstellungenSelect
          id="farbschema-select"
          value={farbschema}
          onChange={(e) => onFarbschemaAendern(e.target.value as Farbschema)}
        >
          {FARBSCHEMA_OPTIONEN.map(({ wert, label }) => (
            <TextAnzeige element="option" key={wert} value={wert} text={label} />
          ))}
        </EinstellungenSelect>
      </EinstellungenZeile>

      <EinstellungenZeile
        label={
          <TextAnzeige
            element="label"
            htmlFor="app-akzentfarbe-select"
            style={{ ...textRollen.standardtext }}
            text="App-Akzentfarbe"
          />
        }
      >
        <FarbAuswahlDropdown
          id="app-akzentfarbe-select"
          wert={appAkzentfarbe}
          onAendern={onAppAkzentfarbeAendern}
          previewVar="--akzent"
        />
      </EinstellungenZeile>

      <EinstellungenZeile
        label={
          <TextAnzeige
            element="label"
            htmlFor="ui-groesse-select"
            style={{ ...textRollen.standardtext }}
            text="Größe der Bedienelemente"
          />
        }
      >
        <EinstellungenSelect
          id="ui-groesse-select"
          value={uiGroesse}
          onChange={(e) => onUiGroesseAendern(e.target.value as UiGroesse)}
        >
          {UI_GROESSEN.map((wert) => (
            <TextAnzeige
              element="option"
              key={wert}
              value={wert}
              text={UI_GROESSE_BEZEICHNUNG[wert]}
            />
          ))}
        </EinstellungenSelect>
      </EinstellungenZeile>

      {appUpdates ? (
        <AppUpdateOption
          zustaendigkeit={appUpdates.zustaendigkeit}
          automatischSuchen={appUpdates.automatischSuchen}
          onAendern={appUpdates.onAendern}
        />
      ) : null}
    </>
  );
}
