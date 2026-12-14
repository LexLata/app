// Bindet den Eu-Importindexkern an Node-Fetch und das Cloud-Staging an.
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { verarbeiteEuImportindex } from '@/lib/import/intern/importindex-erstellung/importindex-erstellung.index';
import { aktualisiereCloudImportindex, type CloudImportindexAuftrag } from './cloudImportindex';

export async function aktualisiereCloudImportindexEu(auftrag: CloudImportindexAuftrag) {
  const { abrufen, signal } = auftrag;
  return aktualisiereCloudImportindex(NORMGEBER_EU, auftrag, (speichern) =>
    verarbeiteEuImportindex({
      abrufen: (url, optionen) => {
        const timeout = AbortSignal.timeout(60_000);
        return abrufen(url, {
          ...optionen,
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
      },
      pruefeAbbruch: () => signal?.aborted === true,
      speichern: (xml, abrufbeginn) => speichern(xml, abrufbeginn),
    }),
  );
}
