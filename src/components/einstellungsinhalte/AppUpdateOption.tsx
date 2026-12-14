// Zeigt die App-Update-Einstellung oder den Hinweis zur zuständigen Paketverwaltung.
import { useState } from 'react';
import { EinstellungenCheckboxZeile } from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import type { AppUpdateZustaendigkeitMeldung } from '@/lib/domain/app/appUpdate';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';

export function AppUpdateOption({
  zustaendigkeit,
  automatischSuchen,
  onAendern,
}: {
  zustaendigkeit: AppUpdateZustaendigkeitMeldung | null;
  automatischSuchen: boolean;
  onAendern: (wert: boolean) => void;
}) {
  const textRollen = useTextRollen();
  const [linkFehler, setLinkFehler] = useState(false);
  switch (zustaendigkeit?.zustaendigkeit) {
    case 'selbstupdate':
    case 'linuxPaketinstallation':
      return (
        <EinstellungenCheckboxZeile
          checked={automatischSuchen}
          onChange={onAendern}
          text="Automatisch nach Updates suchen"
        />
      );
    case 'windowsPaketkontextUnbekannt':
      return (
        <TextAnzeige
          element="p"
          style={textRollen.standardtext}
          text="Die Updatezuständigkeit dieser Installation konnte nicht ermittelt werden. Die App-Update-Suche ist deaktiviert."
        />
      );
    case 'windowsPaketverwaltung':
      return (
        <div style={textRollen.standardtext}>
          <TextAnzeige
            element="p"
            text="LexLata wird über den Microsoft Store aktualisiert. Die automatische Aktualisierung richtet sich nach den Store-Einstellungen."
          />
          {zustaendigkeit.storeProduktlink ? (
            <TextAnzeige
              element="a"
              href={zustaendigkeit.storeProduktlink}
              text="LexLata im Microsoft Store"
              style={{ color: 'var(--akzent)', textDecoration: 'underline' }}
              onClick={(ereignis) => {
                ereignis.preventDefault();
                setLinkFehler(false);
                void rufeBefehl('app_update_store_produktseite_oeffnen').catch(() =>
                  setLinkFehler(true),
                );
              }}
            />
          ) : null}
          {linkFehler ? (
            <TextAnzeige role="alert" text=" (Link konnte nicht geöffnet werden.)" />
          ) : null}
        </div>
      );
    case undefined:
      return null;
  }
}
