// Prüft den Workflow-Modus des Cloud-Einstiegs: Token, Repository-Prüfung und Berichtslink.
import { afterEach, expect, it, vi } from 'vitest';
import { fuehreCloudLaufAus } from './cloud.index';

// Den eigentlichen Workflow decken die Git-Publikationstests ab; hier zählt nur der Einstieg.
const workflow = vi.hoisted((): { aufrufe: unknown[]; tokenBeimStart: string | undefined } => ({
  aufrufe: [],
  tokenBeimStart: '',
}));
vi.mock('./cloudWorkflow', () => ({
  fuehreCloudWorkflowAus: async (auftrag: {
    meldeBericht: (pfad: string, commit: string) => void;
    erstellePruefPR: (
      branch: { branch: string; basiscommit: string; commit: string },
      pfad: string,
    ) => Promise<void>;
  }) => {
    workflow.aufrufe.push(auftrag);
    workflow.tokenBeimStart = process.env.LEXLATA_PUBLIKATIONSTOKEN;
    const pfad = 'laufberichte/gesetze/2026/12/2026-12-14-lauf-7.json';
    auftrag.meldeBericht(pfad, 'c'.repeat(40));
    await auftrag.erstellePruefPR(
      { branch: 'pruefung/gesetze/lauf-7', basiscommit: 'a'.repeat(40), commit: 'c'.repeat(40) },
      pfad,
    );
  },
}));

const werte = {
  workflow: 'gesetze',
  bestand: 'daten',
  ausgabe: 'ablauf',
  basiscommit: 'a'.repeat(40),
  release: 'v1.2.3',
};

function umgebung(githubRepository: string | undefined) {
  if (githubRepository === undefined) delete process.env.GITHUB_REPOSITORY;
  else process.env.GITHUB_REPOSITORY = githubRepository;
  process.env.LEXLATA_PUBLIKATIONSTOKEN = 'geheim';
  return {
    repository: process.cwd(),
    env: process.env,
    abrufen: vi.fn<typeof fetch>(),
    signal: new AbortController().signal,
    ausgeben: vi.fn<(text: string) => void>(),
    melden: vi.fn<(text: string) => void>(),
    erstellePruefPR: vi.fn<(daten: { token: string; branch: string }) => Promise<void>>(),
  };
}

const vorher = { ...process.env };
afterEach(() => {
  workflow.aufrufe.length = 0;
  for (const name of ['GITHUB_REPOSITORY', 'LEXLATA_PUBLIKATIONSTOKEN'])
    if (vorher[name] === undefined) delete process.env[name];
    else process.env[name] = vorher[name];
});

it('entfernt das Token aus der Umgebung und gibt den Link zum Laufbericht aus', async () => {
  const lauf = umgebung('LexLata/gesetze');
  await expect(fuehreCloudLaufAus(werte, lauf)).resolves.toBe(0);
  expect(process.env.LEXLATA_PUBLIKATIONSTOKEN).toBeUndefined();
  expect(workflow.tokenBeimStart).toBeUndefined();
  expect(lauf.ausgeben).toHaveBeenCalledWith(
    `Laufbericht: https://github.com/LexLata/gesetze/blob/${'c'.repeat(40)}/laufberichte/gesetze/2026/12/2026-12-14-lauf-7.json`,
  );
  // Nur der Prüf-PR erhält das Token noch.
  expect(lauf.erstellePruefPR).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ token: 'geheim', branch: 'pruefung/gesetze/lauf-7' }),
  );
});

it.each([undefined, 'fremd/gesetze', 'LexLata/app'])(
  'verweigert den Lauf für Repository %s',
  async (githubRepository) => {
    const lauf = umgebung(githubRepository);
    await expect(fuehreCloudLaufAus(werte, lauf)).rejects.toThrow(
      'Der Cloud-Workflow ist unvollständig konfiguriert.',
    );
    expect(process.env.LEXLATA_PUBLIKATIONSTOKEN).toBeUndefined();
    expect(workflow.aufrufe).toEqual([]);
  },
);

it.each([
  [{ workflow: 'gesetze' }, ['de-bund', 'eu']],
  [{ workflow: 'importindizes' }, ['de-bund', 'eu']],
  [{ workflow: 'importindizes', 'nur-bund': true }, ['de-bund']],
])('gibt die Cloud-Konfiguration ohne Lauf maschinenlesbar aus (%o)', async (auswahl, erwartet) => {
  const lauf = umgebung('LexLata/gesetze');
  await expect(fuehreCloudLaufAus({ ...auswahl, konfiguration: true }, lauf)).resolves.toBe(0);
  expect(lauf.ausgeben).toHaveBeenCalledOnce();
  expect(JSON.parse(String(lauf.ausgeben.mock.calls[0]?.[0]))).toMatchObject({
    landesrechtAktiv: false,
    vorgeseheneNormgeber: erwartet,
    browser: false,
  });
  expect(workflow.aufrufe).toEqual([]);
  expect(lauf.abrufen).not.toHaveBeenCalled();
  // Die Abfrage berührt das Publikationstoken nicht.
  expect(process.env.LEXLATA_PUBLIKATIONSTOKEN).toBe('geheim');
});

it.each([{}, { workflow: 'unbekannt' }, { workflow: 'gesetze', 'nur-bund': true }])(
  'lehnt eine unvollständige Konfigurationsabfrage ab (%o)',
  async (auswahl) => {
    await expect(
      fuehreCloudLaufAus({ ...auswahl, konfiguration: true }, umgebung('LexLata/gesetze')),
    ).rejects.toThrow('--workflow gesetze|importindizes');
  },
);

it.each([false, true])(
  'lehnt einen Einzellauf für deaktiviertes Landesrecht vor jedem Abruf ab (Importindex: %s)',
  async (importindex) => {
    const lauf = umgebung('LexLata/gesetze');
    await expect(
      fuehreCloudLaufAus({ normgeber: 'de-bw', importindex, ausgabe: 'staging' }, lauf),
    ).rejects.toThrow('Landesrecht BW ist in der Cloud-Konfiguration deaktiviert');
    expect(lauf.abrufen).not.toHaveBeenCalled();
    expect(lauf.ausgeben).not.toHaveBeenCalled();
  },
);
