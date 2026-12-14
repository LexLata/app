// Interface des gemeinsamen Tastenkürzel-Katalogs.
export {
  findeTastenkuerzel,
  tastenkuerzelAnzeige,
  reservierteTastenkuerzel,
  parseTastenkuerzel,
  tastenkuerzelFamilie,
  tastenkuerzelKatalog,
} from './tastenkuerzelKatalog';
export {
  gesetzeskurzbefehlAlsText,
  gesetzeskurzbefehlGleich,
  gesetzeskurzbefehlVonEvent,
  pruefeGesetzeskurzbefehl,
  findeGesetzFuerEvent,
  schlageGesetzeskurzbefehlVor,
  type Gesetzeskurzbefehl,
  type KurzbefehlPruefung,
} from './gesetzeskurzbefehl';
