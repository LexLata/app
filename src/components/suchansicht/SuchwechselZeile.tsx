// Gemeinsame Darstellung der Aktionen zum Wechsel zwischen Normmodus und Volltextmodus.
import { CaretRight, MagnifyingGlass } from '@phosphor-icons/react';
import { Listenzeile } from '@/components/bedienbausteine/listenzeile/listenzeile.index';
import { OeffnenIcon } from '@/components/bedienbausteine/Schnellaktionssymbole';
import { TextAnzeige, TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { useStilPlattformart } from '@/hooks/einstellungen/useUiGroesse';
import { useIconGroessen, useTextRollen } from '@/hooks/stil/useTextRollen';
import { tastenkuerzelAnzeige } from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
import { usePlattform } from '@/hooks/utils/usePlattform';
import { SuchleisteKeinErgebnis } from './SuchleisteKeinErgebnis';

export function VolltextWechselangebot({
  suchtext,
  markiert,
  onWechseln,
}: {
  suchtext: string;
  markiert: boolean;
  onWechseln: () => void;
}) {
  return (
    <>
      <SuchleisteKeinErgebnis text="Keine Gesetze oder Normen gefunden" />
      <SuchwechselZeile
        ziel="volltextmodus"
        beschriftung={`„${suchtext}“ im Volltext suchen`}
        index={0}
        markiert={markiert}
        onWechseln={onWechseln}
      />
    </>
  );
}

export function OeffnenWechselangebot({
  index,
  markiert,
  mitTrennlinie,
  onWechseln,
  onMausBewegung,
}: {
  index: number;
  markiert: boolean;
  mitTrennlinie: boolean;
  onWechseln: () => void;
  onMausBewegung?: () => void;
}) {
  return (
    <div style={mitTrennlinie ? { borderBottom: '1px solid var(--rahmen)' } : undefined}>
      <SuchwechselZeile
        ziel="normmodus"
        beschriftung="Gesetz oder Norm öffnen"
        index={index}
        markiert={markiert}
        onWechseln={onWechseln}
        onMausBewegung={onMausBewegung}
      />
    </div>
  );
}

function SuchwechselZeile({
  ziel,
  beschriftung,
  index,
  markiert,
  onWechseln,
  onMausBewegung,
}: {
  ziel: 'normmodus' | 'volltextmodus';
  beschriftung: string;
  index: number;
  markiert: boolean;
  onWechseln: () => void;
  onMausBewegung?: () => void;
}) {
  const { istMac } = usePlattform();
  const mobil = useStilPlattformart() === 'mobile';
  const icon = useIconGroessen();
  const textRollen = useTextRollen();
  return (
    <Listenzeile
      data-idx={index}
      markiert={markiert}
      fokussierbar
      onClick={onWechseln}
      onMouseMove={onMausBewegung}
      onKeyDown={(e) => {
        if (
          e.defaultPrevented ||
          e.nativeEvent.isComposing ||
          e.ctrlKey ||
          e.altKey ||
          e.metaKey ||
          e.shiftKey
        )
          return;
        if (e.key !== ' ' && !(ziel === 'normmodus' && e.key === 'Enter')) return;
        e.preventDefault();
        if (!e.repeat) onWechseln();
      }}
    >
      {ziel === 'normmodus' ? (
        <OeffnenIcon />
      ) : (
        <MagnifyingGlass size={icon.standard} aria-hidden="true" style={{ flexShrink: 0 }} />
      )}
      <TextAttributElement
        element="span"
        title={beschriftung}
        style={{
          ...textRollen.standardtext,
          flex: 1,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'pre',
        }}
      >
        <TextAnzeige text={beschriftung} />
      </TextAttributElement>
      {mobil ? (
        <CaretRight
          size={icon.standard}
          aria-hidden="true"
          style={{ color: 'var(--text-sekundaer)', flexShrink: 0 }}
        />
      ) : markiert ? (
        <span aria-hidden="true" style={{ color: 'var(--text-sekundaer)' }}>
          <TextAnzeige text={tastenkuerzelAnzeige('oeffnen-eintrag-oeffnen', istMac)} />
        </span>
      ) : (
        <></>
      )}
    </Listenzeile>
  );
}
