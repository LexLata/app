// Prüft die Cloud-Schwellen mit bereits aufgeteilten Sätzen aus vollständigen GesetzesXMLs.
import { expect, it } from 'vitest';
import { pruefeCloudPlausibilitaet } from './cloudPlausibilitaet';

function gesetz(...saetze: string[]): string {
  const inhalt = saetze.map((satz, i) => `<satz zahl="${i + 1}">${satz}</satz>`).join('');
  return `<gesetz version="1"><infos><kurztitel>TestG</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="n1-p"><bezeichnung>§ 1</bezeichnung><text>${inhalt}</text></norm></inhalt></gesetz>`;
}

it('erlaubt genau 30 Prozent Zeichenabweichung und 70 Prozent Satzüberlappung', () => {
  const saetze = Array<string>(10).fill('Ab.');
  const alt = gesetz(...saetze);
  const grenze = gesetz(...saetze.slice(0, 7), 'Abcde.', 'Abcde.', 'Abcde.');
  expect(pruefeCloudPlausibilitaet(alt, grenze)).toEqual({
    gruende: [],
    zeichenAlt: 30,
    zeichenNeu: 39,
    saetzeAlt: 10,
    saetzeNeu: 10,
    gleicheSaetze: 7,
  });
  const ueber = gesetz(...saetze.slice(0, 7), 'Abcde.', 'Abcde.', 'Abcdef.');
  expect(pruefeCloudPlausibilitaet(alt, ueber).gruende).toEqual(['zeichenlaenge']);
});

it('markiert gleich lange Inhaltsänderungen unterhalb von 70 Prozent', () => {
  const saetze = Array<string>(10).fill('Ab.');
  const alt = gesetz(...saetze);
  const neu = gesetz(...saetze.slice(0, 6), ...Array<string>(4).fill('Cd.'));
  expect(pruefeCloudPlausibilitaet(alt, neu)).toMatchObject({
    gruende: ['satzueberlappung'],
    zeichenAlt: 30,
    zeichenNeu: 30,
    gleicheSaetze: 6,
  });
});

it('berücksichtigt Ergänzungen und Entfernungen wiederholter Sätze einzeln', () => {
  const alt = gesetz('Erster.', 'Zweiter.', 'Zweiter.', 'Dritter.');
  const neu = gesetz('Erster.', 'Zweiter.', 'Zweiter.', 'Zweiter.');
  for (const [von, nach] of [
    [alt, neu],
    [neu, alt],
  ] as const) {
    expect(pruefeCloudPlausibilitaet(von, nach)).toMatchObject({ gleicheSaetze: 3, gruende: [] });
  }
  expect(pruefeCloudPlausibilitaet(alt, gesetz('Zweiter.'))).toMatchObject({
    gleicheSaetze: 1,
    gruende: ['zeichenlaenge', 'satzueberlappung'],
  });
});

it('wertet leere Satzmengen und eine leere Zeichenbasis eindeutig aus', () => {
  expect(pruefeCloudPlausibilitaet(gesetz(' '), gesetz()).gruende).toEqual([]);
  expect(pruefeCloudPlausibilitaet(gesetz(), gesetz('Neu.')).gruende).toEqual([
    'zeichenlaenge',
    'satzueberlappung',
  ]);
});

it('vergleicht normalisierte Satztexte ohne Formatierungs- und Unicode-Unterschiede', () => {
  expect(pruefeCloudPlausibilitaet(gesetz('Ä und\n  B.'), gesetz('Ä und B.'))).toMatchObject({
    gleicheSaetze: 1,
    gruende: [],
  });
});
