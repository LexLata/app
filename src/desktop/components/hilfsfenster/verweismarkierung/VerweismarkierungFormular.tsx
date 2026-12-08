// Desktop-Hülle für das gemeinsame Verweisformular.
import { type ComponentProps, type ReactElement, type RefObject } from 'react';
import { VerweisFormularInhalt } from '@/components/markierungsformulare/markierungsformulare.index';
import { HilfsfensterFormularRahmen } from '@/desktop/components/hilfsfenster/gemeinsam/HilfsfensterFormularRahmen';

type VerweismarkierungFormularProps = Omit<
  ComponentProps<typeof VerweisFormularInhalt>,
  'rahmen' | 'mobil' | 'aktiv'
> & { inhaltRef: RefObject<HTMLDivElement | null> };

export default function VerweismarkierungFormular({
  inhaltRef,
  kontext,
  inhalt,
}: VerweismarkierungFormularProps) {
  return (
    <VerweisFormularInhalt
      kontext={kontext}
      inhalt={inhalt}
      rahmen={(aktionen: ReactElement | undefined, formular: ReactElement) => (
        <HilfsfensterFormularRahmen
          inhaltRef={inhaltRef}
          beschriftung="Verweis"
          aktionen={aktionen ?? <></>}
        >
          {formular}
        </HilfsfensterFormularRahmen>
      )}
    />
  );
}
