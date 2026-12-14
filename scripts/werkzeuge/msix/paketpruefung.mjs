// Prüft Nutzlast, Manifest und Blockkarte eines unsignierten MSIX ohne Windows-Toolchain.
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { posix } from 'node:path';
import { unzipSync } from 'fflate';
import { SaxesParser } from 'saxes';
import { EXE, MANIFEST } from './paketinhalt.mjs';

const BLOCKKARTE = 'AppxBlockMap.xml';
const INHALTSTYPEN = '[Content_Types].xml';
const INHALTSTYPEN_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const BLOCK_NS = 'http://schemas.microsoft.com/appx/2010/blockmap';
const BLOCKGROESSE = 64 * 1024;
const MAX_EXE = 256 * 1024 * 1024;
const MAX_XML = 1024 * 1024;

export function sha256(bytes, format = 'hex') {
  return createHash('sha256').update(bytes).digest(format);
}

function xmlBaum(xml, dateiname) {
  const stapel = [{ kinder: [] }];
  try {
    const parser = new SaxesParser({ xmlns: true });
    parser.on('doctype', () => {
      throw new Error('DOCTYPE unzulässig');
    });
    parser.on('opentag', ({ uri, local, attributes }) => {
      const attribute = Object.values(attributes)
        .filter((attr) => attr.uri !== 'http://www.w3.org/2000/xmlns/')
        .map((attr) => [attr.uri, attr.local, attr.value])
        .sort();
      stapel.push({ uri, name: local, attribute, kinder: [], text: '' });
    });
    const text = (abschnitt) => {
      if (stapel.length > 1) stapel.at(-1).text += abschnitt;
    };
    parser.on('text', text);
    parser.on('cdata', text);
    parser.on('closetag', () => {
      const element = stapel.pop();
      element.text = element.text.trim();
      stapel.at(-1).kinder.push(element);
    });
    parser
      .write(typeof xml === 'string' ? xml : new TextDecoder('utf-8', { fatal: true }).decode(xml))
      .close();
    return stapel[0].kinder[0];
  } catch (fehler) {
    throw new Error(`Ungültiges XML in ${dateiname}: ${fehler.message}`, { cause: fehler });
  }
}

function attr(element, name) {
  return element.attribute.find(([uri, lokal]) => !uri && lokal === name)?.[2];
}

function liesInhaltstypen(typen) {
  if (typen.name !== 'Types' || typen.uri !== INHALTSTYPEN_NS || typen.text) {
    throw new Error('Ungültige MSIX-Inhaltstypen.');
  }
  const endungen = new Map();
  const paketpfade = new Map();
  for (const eintrag of typen.kinder) {
    const typ = attr(eintrag, 'ContentType');
    if (eintrag.uri !== INHALTSTYPEN_NS || eintrag.kinder.length || eintrag.text || !typ?.trim())
      throw new Error('Ungültiger MSIX-Inhaltstyp.');
    const standard = eintrag.name === 'Default';
    const pfad = attr(eintrag, standard ? 'Extension' : 'PartName')?.toLowerCase();
    const tabelle = standard ? endungen : paketpfade;
    const gueltig = standard
      ? pfad && !/[./\\\s]/.test(pfad)
      : eintrag.name === 'Override' && pfad?.startsWith('/');
    if (!gueltig || tabelle.has(pfad))
      throw new Error('Ungültige Zuordnung eines MSIX-Inhaltstyps.');
    tabelle.set(pfad, typ);
  }
  return { endungen, paketpfade };
}

function pruefeInhaltstypen(dateien) {
  const { endungen, paketpfade } = liesInhaltstypen(xmlBaum(dateien[INHALTSTYPEN], INHALTSTYPEN));
  for (const dateiname of Object.keys(dateien)) {
    if (dateiname === INHALTSTYPEN) continue;
    const pfad = `/${dateiname}`.toLowerCase();
    const endung = posix.extname(pfad).slice(1);
    const typ =
      paketpfade.get(pfad) ?? paketpfade.get(encodeURI(pfad).toLowerCase()) ?? endungen.get(endung);
    if (!typ) throw new Error(`MSIX-Inhaltstyp fehlt für ${dateiname}.`);
    if (
      (dateiname === MANIFEST && typ !== 'application/vnd.ms-appx.manifest+xml') ||
      (dateiname === BLOCKKARTE && typ !== 'application/vnd.ms-appx.blockmap+xml')
    )
      throw new Error(`Falscher MSIX-Inhaltstyp für ${dateiname}.`);
  }
}

function pruefeBloecke(dateiname, inhalt, eintraege) {
  const letzter = eintraege.at(-1);
  const hatDateihash =
    letzter?.uri === 'http://schemas.microsoft.com/appx/2021/blockmap' &&
    letzter.name === 'FileHash';
  const bloecke = hatDateihash ? eintraege.slice(0, -1) : eintraege;
  if (bloecke.length !== Math.ceil(inhalt.length / BLOCKGROESSE)) {
    throw new Error(`Falsche Anzahl Blöcke in der Blockkarte: ${dateiname}`);
  }
  for (const [index, block] of bloecke.entries()) {
    const start = index * BLOCKGROESSE;
    const hash = sha256(inhalt.subarray(start, start + BLOCKGROESSE), 'base64');
    if (block.uri !== BLOCK_NS || block.name !== 'Block' || attr(block, 'Hash') !== hash) {
      throw new Error(`Falscher Blockhash: ${dateiname}, Block ${index + 1}`);
    }
  }
  if (hatDateihash && attr(letzter, 'Hash') !== sha256(inhalt, 'base64')) {
    throw new Error(`Falscher Dateihash in der Blockkarte: ${dateiname}`);
  }
}

function pruefeBlockkarte(dateien) {
  const blockkarte = xmlBaum(dateien[BLOCKKARTE], BLOCKKARTE);
  if (
    blockkarte.uri !== BLOCK_NS ||
    blockkarte.name !== 'BlockMap' ||
    attr(blockkarte, 'HashMethod') !== 'http://www.w3.org/2001/04/xmlenc#sha256'
  ) {
    throw new Error('Ungültige MSIX-Blockkarte oder falscher Hashalgorithmus.');
  }
  const erwartet = new Map(Object.entries(dateien));
  erwartet.delete(BLOCKKARTE);
  erwartet.delete(INHALTSTYPEN);
  for (const eintrag of blockkarte.kinder) {
    const name = attr(eintrag, 'Name')?.replaceAll('\\', '/');
    const inhalt = erwartet.get(name);
    if (
      eintrag.uri !== BLOCK_NS ||
      eintrag.name !== 'File' ||
      !inhalt ||
      attr(eintrag, 'Size') !== String(inhalt.length)
    ) {
      throw new Error(`Unerwartete Datei oder falsche Dateigröße in der Blockkarte: ${name}`);
    }
    pruefeBloecke(name, inhalt, eintrag.kinder);
    erwartet.delete(name);
  }
  if (erwartet.size)
    throw new Error(`Datei fehlt in der Blockkarte: ${erwartet.keys().next().value}`);
}

function pruefeExe(bytes) {
  const exe = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pe = exe.length >= 64 ? exe.readUInt32LE(0x3c) : -1;
  if (
    pe < 64 ||
    pe > exe.length - 6 ||
    exe.toString('ascii', 0, 2) !== 'MZ' ||
    exe.readUInt32LE(pe) !== 0x4550 ||
    exe.readUInt16LE(pe + 4) !== 0x8664
  ) {
    throw new Error(`Keine x64-EXE: ${EXE}`);
  }
}

function textressource(pfad) {
  return /\.(xml|json|svg|txt)$/i.test(pfad);
}

function pruefeInhalt(dateien, soll) {
  for (const [pfad, quelle] of [...soll.ressourcen, ...soll.logos]) {
    const inhalt = Buffer.from(dateien[pfad]);
    // Ein Windows-Checkout kann Textressourcen mit CRLF statt LF enthalten.
    const gleich = textressource(pfad)
      ? inhalt.toString('latin1').replaceAll('\r\n', '\n') ===
        quelle.toString('latin1').replaceAll('\r\n', '\n')
      : inhalt.equals(quelle);
    if (!gleich) throw new Error(`Abweichender Inhalt der Paketdatei: ${pfad}`);
  }
}

function archivLesen(paketpfad, soll) {
  const erwartet = new Map([
    [MANIFEST, MAX_XML],
    [INHALTSTYPEN, MAX_XML],
    [BLOCKKARTE, MAX_XML],
    [EXE, MAX_EXE],
    ...[...soll.ressourcen, ...soll.logos].map(([pfad, bytes]) => [
      pfad,
      textressource(pfad) ? bytes.length * 2 : bytes.length,
    ]),
  ]);
  if (
    statSync(paketpfad).size > [...erwartet.values()].reduce((summe, groesse) => summe + groesse, 0)
  ) {
    throw new Error('MSIX überschreitet die erwartete Paketgröße.');
  }
  const archiv = readFileSync(paketpfad);
  const dateien = unzipSync(archiv, {
    filter({ name, originalSize }) {
      const maximum = erwartet.get(name);
      if (maximum === undefined) throw new Error(`Unerwartete oder doppelte MSIX-Datei: ${name}`);
      if (originalSize > maximum) throw new Error(`MSIX-Datei größer als erwartet: ${name}`);
      erwartet.delete(name);
      return true;
    },
  });
  if (erwartet.size) throw new Error(`Datei fehlt im Paket: ${erwartet.keys().next().value}`);
  return { archiv, dateien };
}

export function paketPruefen(paketpfad, soll) {
  const { archiv, dateien } = archivLesen(paketpfad, soll);
  const istManifest = xmlBaum(dateien[MANIFEST], MANIFEST);
  const sollManifest = xmlBaum(soll.manifest, MANIFEST);
  if (JSON.stringify(istManifest) !== JSON.stringify(sollManifest)) {
    throw new Error('AppxManifest.xml weicht vom erwarteten Store-Manifest ab.');
  }
  pruefeInhaltstypen(dateien);
  pruefeExe(dateien[EXE]);
  pruefeInhalt(dateien, soll);
  pruefeBlockkarte(dateien);
  return { sha256: sha256(archiv), exeSha256: sha256(dateien[EXE]) };
}
