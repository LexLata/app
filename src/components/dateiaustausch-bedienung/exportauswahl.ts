// Kategorien und Konkurrenzregeln der gemeinsamen Exportauswahl.
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { ExportKategorie } from '@/lib/import-export/import-export.index';

const kategorien: ReadonlyArray<{ kategorie: ExportKategorie; label: string }> = [
  { kategorie: 'alleGesetze', label: 'Gesetze' },
  { kategorie: 'alleMarkierungen', label: 'Markierungen' },
  { kategorie: 'alleFavoriten', label: 'Favoriten' },
  { kategorie: 'alleNichtamtlicheTitel', label: 'Nichtamtliche Titel' },
  { kategorie: 'lesezeichen', label: 'Lesezeichen' },
  { kategorie: 'gesetzeskurzbefehle', label: 'Gesetzeskurzbefehle' },
  { kategorie: 'ausgewaehlteGesetze', label: 'Ausgewählte Gesetze' },
  { kategorie: 'importindizes', label: 'Importindizes' },
  { kategorie: 'einstellungen', label: 'Einstellungen' },
  { kategorie: 'vollstaendigeSammlung', label: 'Vollständige Sammlung' },
];

export function exportkategorien(aktuellesGesetz: Gesetzesreferenz | null) {
  return aktuellesGesetz
    ? [
        {
          kategorie: 'aktuellesGesetz' as const,
          label: `Aktuelles Gesetz (${aktuellesGesetz.kurztitel})`,
        },
        ...kategorien,
      ]
    : kategorien;
}

export function wechsleExportauswahl(
  auswahl: ReadonlySet<ExportKategorie>,
  kategorie: ExportKategorie,
): Set<ExportKategorie> {
  const naechsteAuswahl = new Set(auswahl);
  if (naechsteAuswahl.delete(kategorie)) return naechsteAuswahl;
  if (kategorie === 'vollstaendigeSammlung') return new Set([kategorie]);

  naechsteAuswahl.delete('vollstaendigeSammlung');
  if (kategorie === 'aktuellesGesetz') naechsteAuswahl.delete('alleGesetze');
  if (kategorie === 'alleGesetze') naechsteAuswahl.delete('aktuellesGesetz');
  naechsteAuswahl.add(kategorie);
  return naechsteAuswahl;
}
