// Gemeinsame Rückmeldung für die Löschaktion auf Desktop und Mobilgeräten.
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { zeigeBanner } from '@/lib/banner/banner.index';

/** Meldet belegte Sperren sowie Fehler vor und nach bestätigter Dateilöschung. */
export async function loescheGesetzMitRueckmeldung(
  referenz: Gesetzesreferenz,
  geloescht: (gesetz: Gesetzesreferenz) => void,
): Promise<boolean> {
  let ergebnis;
  try {
    const { loescheGesetz } = await import('@/lib/persistenz/gesetz/gesetz.index');
    ergebnis = await loescheGesetz(referenz, geloescht);
  } catch (fehler) {
    console.error('Gesetz konnte nicht gelöscht werden:', fehler);
    zeigeBanner({
      art: 'bedienhinweis',
      text: 'Das Gesetz konnte nicht gelöscht werden.',
      typ: 'fehler',
    });
    return false;
  }
  if (ergebnis.benachrichtigung === 'beschaeftigt') {
    zeigeBanner({
      art: 'bedienhinweis',
      text: 'Dieses Gesetz wird gerade an anderer Stelle bearbeitet.',
    });
    return false;
  }
  if (ergebnis.benachrichtigung === 'fehlgeschlagen') {
    console.error('Fensterabgleich nach Löschung fehlgeschlagen:', ergebnis.fehler);
    zeigeBanner({
      art: 'systemfehler',
      text: 'Das Gesetz wurde gelöscht. Andere Fenster konnten nicht benachrichtigt werden.',
      typ: 'fehler',
    });
  }
  if (ergebnis.folgefehler?.length) {
    console.error('Nachbereinigung nach Löschung fehlgeschlagen:', ergebnis.folgefehler);
    zeigeBanner({
      art: 'systemfehler',
      text: 'Das Gesetz wurde gelöscht. Die Nachbereinigung konnte nicht vollständig abgeschlossen werden.',
      typ: 'fehler',
    });
  }
  return true;
}
