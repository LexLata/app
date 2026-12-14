// Öffnet für einen veröffentlichten Prüfbranch genau einen PR im öffentlichen Datenrepository.
export async function erstelleGitHubPruefPR({
  abrufen,
  token,
  branch,
  basiscommit,
  commit,
  release,
  berichtspfad,
}) {
  const antwort = await abrufen('https://api.github.com/repos/LexLata/gesetze/pulls', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      head: branch,
      base: 'main',
      title: `Daten prüfen (${branch})`,
      body: [
        `Ursprünglicher Basiscommit: \`${basiscommit}\``,
        `Prüfcommit: \`${commit}\``,
        release.startsWith('commit:')
          ? `App-Commit: \`${release.slice(7)}\``
          : `App-Release: \`${release}\``,
        `Laufbericht: \`${berichtspfad}\``,
        '',
        'Freigabe gemäß Betreiberanleitung mit geprüftem Fast-forward auf main.',
      ].join('\n'),
    }),
  });
  if (antwort.status !== 201)
    throw new Error(`Der Prüf-PR konnte nicht erstellt werden (HTTP ${antwort.status}).`);
}
