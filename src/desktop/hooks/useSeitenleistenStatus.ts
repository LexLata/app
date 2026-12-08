// useSeitenleistenStatus.ts
// Bündelt den gemeldeten Status der Gesetzestextansicht für Leisten und Einführung.
import { useCallback, useEffect, useRef, useState } from 'react';

type KlappstufenStatus = {
  zuklappen: () => void;
  aufklappen: () => void;
  kannZuklappen: boolean;
  kannAufklappen: boolean;
};

export function useSeitenleistenStatus(gesetzOffen: boolean) {
  // Gesetzestextansicht meldet reaktiven Favoriten- und Klappstufenstatus für Leiste und Einführung.
  const [favoritenStatus, setFavoritenStatus] = useState<{
    istAktuellFavorit: boolean;
    favoritenleisteSichtbar: boolean;
    favoritenEintraege: { bezeichnung: string; xmlId: string }[];
    favoritAufrufen: (xmlId: string) => void;
  }>({
    istAktuellFavorit: false,
    favoritenleisteSichtbar: false,
    favoritenEintraege: [],
    favoritAufrufen: () => {},
  });
  const [klappstufenStatus, setKlappstufenStatusIntern] = useState<KlappstufenStatus>({
    zuklappen: () => {},
    aufklappen: () => {},
    kannZuklappen: false,
    kannAufklappen: false,
  });

  // Die Ansicht meldet im Layout-Effect. Die Einführung benötigt beim Wechsel
  // der Teilaktion bereits die neueste Meldung, auch vor dem nächsten Render.
  const klappstufenStatusRef = useRef<KlappstufenStatus | null>(null);
  const setKlappstufenStatus = useCallback((status: KlappstufenStatus) => {
    klappstufenStatusRef.current = status;
    setKlappstufenStatusIntern(status);
  }, []);

  // Ohne Gesetz meldet die unmontierte Gesetzestextansicht keinen neuen Status.
  useEffect(() => {
    if (gesetzOffen) return;
    setFavoritenStatus({
      istAktuellFavorit: false,
      favoritenleisteSichtbar: false,
      favoritenEintraege: [],
      favoritAufrufen: () => {},
    });
    klappstufenStatusRef.current = null;
    setKlappstufenStatusIntern({
      zuklappen: () => {},
      aufklappen: () => {},
      kannZuklappen: false,
      kannAufklappen: false,
    });
  }, [gesetzOffen]);

  return {
    favoritenStatus,
    setFavoritenStatus,
    klappstufenStatus,
    klappstufenStatusRef,
    setKlappstufenStatus,
  };
}
