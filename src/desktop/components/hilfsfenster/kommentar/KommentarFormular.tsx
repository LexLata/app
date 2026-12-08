// Desktop-Hülle für das gemeinsame Kommentarformular.
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { type ComponentProps, type RefObject } from 'react';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { KommentarFormularInhalt } from '@/components/markierungsformulare/markierungsformulare.index';
import { HilfsfensterFormularRahmen } from '@/desktop/components/hilfsfenster/gemeinsam/HilfsfensterFormularRahmen';

type KommentarFormularInhaltProps = ComponentProps<typeof KommentarFormularInhalt>;
type KommentarFormularInhaltDaten = KommentarFormularInhaltProps['inhalt'];

interface KommentarFormularProps
  extends KommentarFormularInhaltDaten, Omit<KommentarFormularInhaltProps, 'inhalt'> {
  inhaltRef: RefObject<HTMLDivElement | null>;
  onWiederholen: () => void;
  onTrotzdemSchliessen: () => void;
  onAbbrechen: () => void;
  onFertig: () => void;
}

export default function KommentarFormular({
  inhaltRef,
  onWiederholen,
  onTrotzdemSchliessen,
  onAbbrechen,
  onFertig,
  kontext,
  onEnter,
  automatischFokussieren,
  ...inhalt
}: KommentarFormularProps) {
  const buttonRollen = useButtonRollen();
  const { laeuft, kommentarText, gespeichert, uebertragungOffen } = inhalt;
  return (
    <HilfsfensterFormularRahmen
      inhaltRef={inhaltRef}
      beschriftung="Kommentar"
      aktionen={
        <>
          <button
            type="button"
            style={buttonRollen.sekundaerKompakt(laeuft)}
            onClick={uebertragungOffen ? onTrotzdemSchliessen : onAbbrechen}
            disabled={laeuft}
          >
            <TextAnzeige text={uebertragungOffen ? 'Trotzdem schließen' : 'Abbrechen'} />
          </button>
          <button
            type="button"
            style={buttonRollen.primaerKompakt(laeuft || !kommentarText.trim())}
            onClick={uebertragungOffen ? onWiederholen : onFertig}
            disabled={laeuft || !kommentarText.trim()}
          >
            <TextAnzeige
              text={
                uebertragungOffen ? 'Erneut versuchen' : gespeichert ? 'Schließen' : 'Speichern'
              }
            />
          </button>
        </>
      }
    >
      <KommentarFormularInhalt
        kontext={kontext}
        inhalt={inhalt}
        onEnter={onEnter}
        automatischFokussieren={automatischFokussieren}
      />
    </HilfsfensterFormularRahmen>
  );
}
