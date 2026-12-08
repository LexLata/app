// workflow-regeln.ts
// Gemeinsame Sicherheitsregeln manuell gestarteter Workflows (Release-Bau, Website-Deployment)
// für deren Tests: nur workflow_dispatch, nur Leserechte, kein Cache, Actions per SHA,
// Checkout ohne gespeicherte Zugangsdaten.

/** Workflow-Text ohne Kommentarzeilen und Zeilenendkommentare. */
export function ohneKommentare(text: string): string {
  return text
    .split('\n')
    .filter((zeile) => !/^\s*#/.test(zeile))
    .map((zeile) => zeile.replace(/\s+#.*$/, ''))
    .join('\n');
}

/** Liefert die verletzten gemeinsamen Sicherheitsregeln eines Workflow-Texts. */
export function workflowRegelverstoesse(text: string): string[] {
  const inhalt = ohneKommentare(text);
  const verstoesse: string[] = [];

  const onBlock = inhalt.match(/^on:\s*\n((?: {2,}.*\n?)*)/m);
  const ausloeser = onBlock?.[1].match(/^ {2}([\w-]+):/gm)?.map((z) => z.trim().slice(0, -1));
  if (!onBlock || ausloeser?.join(',') !== 'workflow_dispatch') {
    verstoesse.push('nur workflow_dispatch');
  }

  const rechte = [...inhalt.matchAll(/^( *)permissions:(.*)\n((?:\1 {2}.*\n?)*)/gm)];
  const nurLesen =
    rechte.length === 1 &&
    rechte[0][1] === '' &&
    rechte[0][2].trim() === '' &&
    rechte[0][3].trim() === 'contents: read';
  if (!nurLesen) verstoesse.push('nur Leserechte');

  if (/\bcache\b|rust-cache/i.test(inhalt)) verstoesse.push('kein Cache');

  const uses = [...inhalt.matchAll(/uses:\s*(\S+)/g)].map((treffer) => treffer[1]);
  if (uses.some((ziel) => !/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(ziel))) {
    verstoesse.push('uses per SHA');
  }

  const checkouts = [...inhalt.matchAll(/uses: *actions\/checkout@\S+\n((?:(?! *- ) +\S.*\n?)*)/g)];
  if (
    checkouts.length === 0 ||
    checkouts.some((treffer) => !/persist-credentials:\s*false\b/.test(treffer[1]))
  ) {
    verstoesse.push('persist-credentials: false');
  }
  return verstoesse;
}
