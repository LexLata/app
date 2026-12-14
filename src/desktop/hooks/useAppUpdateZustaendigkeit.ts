// Rust bestimmt die Zuständigkeit beim Start. Jedes Fenster liest sie bei Bedarf.
import { useEffect, useState } from 'react';
import type { AppUpdateZustaendigkeitMeldung } from '@/lib/domain/app/appUpdate';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';

export async function liesAppUpdateZustaendigkeit(): Promise<AppUpdateZustaendigkeitMeldung | null> {
  try {
    return await rufeBefehl('app_update_zustaendigkeit');
  } catch (fehler) {
    console.error('App-Update-Zuständigkeit konnte nicht gelesen werden:', fehler);
    return null;
  }
}

export function appUpdateSucheErlaubt(zustand: AppUpdateZustaendigkeitMeldung | null): boolean {
  return (
    zustand?.zustaendigkeit === 'selbstupdate' ||
    zustand?.zustaendigkeit === 'linuxPaketinstallation'
  );
}

export function useAppUpdateZustaendigkeit(): AppUpdateZustaendigkeitMeldung | null {
  const [zustand, setZustand] = useState<AppUpdateZustaendigkeitMeldung | null>(null);
  useEffect(() => {
    let aktiv = true;
    void liesAppUpdateZustaendigkeit().then((antwort) => {
      if (aktiv) setZustand(antwort);
    });
    return () => {
      aktiv = false;
    };
  }, []);
  return zustand;
}
