// Gruppiert und segmentiert Blatttext in seinen ursprünglichen UTF-16-Positionen.
import type { ReactNode } from 'react';
import type { Textauszeichnung } from '@/lib/darstellung/darstellung.index';
import {
  geschuetzterBlatttext,
  segmentiereDarstellungstext,
  teileDarstellungssegment,
  type GeschuetztesDarstellungssegment,
} from './darstellungstext';
import { mitUmbruchschutz } from './umbruchschutz';

type Blattausschnitt = {
  seg: GeschuetztesDarstellungssegment;
  segStart: number;
  segEnde: number;
  amAnfang: boolean;
  amEnde: boolean;
  index: number;
};

export function GeschuetzterBlattinhalt({
  text,
  bereiche,
  renderSegment,
}: {
  text: string;
  bereiche: Textauszeichnung[];
  renderSegment: (ausschnitt: Blattausschnitt) => ReactNode;
}) {
  const anzeigeText = geschuetzterBlatttext(text);
  let position = 0;
  const segmente = segmentiereDarstellungstext(anzeigeText, bereiche, true).map((segment) => {
    const segStart = position;
    position += segment.text.text.length;
    return { segment, segStart, segEnde: position };
  });

  return mitUmbruchschutz(anzeigeText, (gruppe, gruppenStart) => {
    const gruppenEnde = gruppenStart + gruppe.text.length;
    return segmente.map(({ segment, segStart, segEnde }, index) => {
      const von = Math.max(gruppenStart, segStart);
      const bis = Math.min(gruppenEnde, segEnde);
      if (bis <= von) return null;
      return renderSegment({
        seg: teileDarstellungssegment(segment, von - segStart, bis - segStart),
        segStart,
        segEnde,
        amAnfang: von === segStart,
        amEnde: bis === segEnde,
        index,
      });
    });
  });
}
