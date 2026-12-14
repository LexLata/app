// GesetzeAktualisierungAbschnitt.tsx
// Einstellungs-Untergruppe „Gesetze“: „LexLata-Datenbank verwenden“ und die Intervalle der
// automatischen Aktualisierung über die LexLata-Datenbank und aus Originalquellen, mit
// rein informativem Hinweis zur Kombination (bewerteIntervalle). Teil von WerkzeugeAbschnitt
// (Desktop und Mobile); reine Darstellung, Werte kommen von außen.
// Bei ausgeschalteter Datenbank ist das Datenbankintervall deaktiviert und behält seinen Wert.

import type { ReactElement } from 'react';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { pxSkaliert } from '@/lib/stil/paddingRollen';
import {
  bewerteIntervalle,
  type Aktualisierungsintervalle,
  type Intervallhinweis,
} from '@/lib/import/gesetzesimport/gesetzesimport.index';
import type {
  DirektAktualisierungsintervall,
  DatenbankAktualisierungsintervall,
} from '@/lib/einstellungen/einstellungen.index';
import {
  EinstellungenCheckboxZeile,
  EinstellungenSelect,
} from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';
import { UntergruppenUeberschrift } from './UntergruppenUeberschrift';

const DATENBANK_OPTIONEN: { wert: DatenbankAktualisierungsintervall; label: string }[] = [
  { wert: 'nie', label: 'Nie' },
  { wert: 'stuendlich', label: 'Stündlich' },
  { wert: 'sechsstuendlich', label: 'Alle 6 Stunden' },
  { wert: 'taeglich', label: 'Täglich' },
  { wert: 'woechentlich', label: 'Wöchentlich' },
];

const DIREKT_OPTIONEN: { wert: DirektAktualisierungsintervall; label: string }[] = [
  { wert: 'nie', label: 'Nie' },
  { wert: 'taeglich', label: 'Täglich' },
  { wert: 'woechentlich', label: 'Wöchentlich' },
  { wert: 'zweiwoechentlich', label: 'Alle zwei Wochen' },
];

/** Warnungen rot wie die Direktwarnung im Aktualisierungs-Overlay, der bloße Hinweis neutral. */
const HINWEISE: Record<Intervallhinweis, { text: string; warnung: boolean }> = {
  ohneDatenbankautomatik: {
    text: 'Ohne automatische Aktualisierung über die LexLata-Datenbank müssen Gesetze regelmäßig vollständig aus den Originalquellen abgerufen und verarbeitet werden. Dies kann längere Zeit dauern und belastet die Originalquellen sowie Ihr Gerät.',
    warnung: true,
  },
  haeufigeDirektabrufe: {
    text: 'Bei dieser Kombination der Aktualisierungsintervalle können häufig vollständige Abrufe aus den Originalquellen erforderlich sein. Dies belastet die Originalquellen sowie Ihr Gerät.',
    warnung: true,
  },
  keineAutomatik: { text: 'Gesetze werden nicht automatisch aktualisiert.', warnung: false },
};

interface GesetzeAktualisierungAbschnittProps extends Aktualisierungsintervalle {
  onDatenbankVerwendenAendern: (wert: boolean) => void;
  onDatenbankIntervallAendern: (wert: DatenbankAktualisierungsintervall) => void;
  onDirektIntervallAendern: (wert: DirektAktualisierungsintervall) => void;
}

export function GesetzeAktualisierungAbschnitt(props: GesetzeAktualisierungAbschnittProps) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const erlaeuterung = { ...textRollen.hinweistext, marginTop: pxSkaliert(6, uiFaktor) };
  const hinweis = bewerteIntervalle(props);
  return (
    <>
      <UntergruppenUeberschrift text="Gesetze" />
      <EinstellungenCheckboxZeile
        marginTop={0}
        checked={props.datenbankVerwenden}
        onChange={props.onDatenbankVerwendenAendern}
        text="LexLata-Datenbank verwenden"
      />
      <TextAnzeige
        element="div"
        style={erlaeuterung}
        text="Ermöglicht den schnelleren Import und die Aktualisierung von Gesetzen über die täglich gepflegte LexLata-Datenbank."
      />
      <Intervallauswahl
        id="datenbank-aktualisierung-select"
        label="Automatische Aktualisierung über die LexLata-Datenbank"
        optionen={DATENBANK_OPTIONEN}
        wert={props.datenbankIntervall}
        deaktiviert={!props.datenbankVerwenden}
        onAendern={props.onDatenbankIntervallAendern}
      />
      <TextAnzeige
        element="div"
        style={erlaeuterung}
        text="Es wird zunächst nur geprüft, für welche Gesetze und Importindizes Neuerungen vorliegen. Nur bei Bedarf werden die Dateien heruntergeladen."
      />
      <Intervallauswahl
        id="auto-aktualisierung-select"
        label="Automatische Aktualisierung aus Originalquellen"
        optionen={DIREKT_OPTIONEN}
        wert={props.direktIntervall}
        onAendern={props.onDirektIntervallAendern}
      />
      <TextAnzeige
        element="div"
        style={erlaeuterung}
        text="Gesetze, deren Inhalt nicht kürzlich geprüft wurde, werden vollständig aus den Originalquellen abgerufen und verarbeitet. Dies ist auch dann erforderlich, wenn sich ihr Inhalt nicht geändert hat."
      />
      {hinweis ? (
        <TextAnzeige
          element="div"
          style={{
            ...erlaeuterung,
            ...(HINWEISE[hinweis].warnung ? { color: 'var(--akzent-warnung)' } : {}),
          }}
          text={HINWEISE[hinweis].text}
        />
      ) : null}
    </>
  );
}

function Intervallauswahl<W extends string>({
  id,
  label,
  optionen,
  wert,
  deaktiviert = false,
  onAendern,
}: {
  id: string;
  label: string;
  optionen: { wert: W; label: string }[];
  wert: W;
  deaktiviert?: boolean;
  onAendern: (wert: W) => void;
}) {
  const textRollen = useTextRollen();
  const abstandRollen = useAbstandRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const eintraege: ReactElement[] = optionen.map((option) => (
    <TextAnzeige element="option" key={option.wert} value={option.wert} text={option.label} />
  ));
  return (
    <>
      <TextAnzeige
        element="label"
        htmlFor={id}
        style={{
          ...textRollen.standardtext,
          display: 'block',
          marginTop: pxSkaliert(10, uiFaktor),
        }}
        text={label}
      />
      <EinstellungenSelect
        id={id}
        value={wert}
        disabled={deaktiviert}
        onChange={(e) => {
          const option = optionen.find((eintrag) => eintrag.wert === e.target.value);
          if (option) onAendern(option.wert);
        }}
        style={{ width: '100%', marginTop: abstandRollen.sehrKompakt }}
      >
        {eintraege}
      </EinstellungenSelect>
    </>
  );
}
