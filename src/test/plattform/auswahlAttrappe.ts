// auswahlAttrappe.ts
// Native Textauswahl (DOM-Selection) als Attrappe für Hook-Tests: linkedom
// bietet keine Selection; die Tests geben nur die gelesenen Teile vor.

/** Einzige Typzusage dieser Attrappe: die Teilattrappe steht für die
 *  vollständige Selection, von der die Prüflinge nur diese Teile lesen. */
export function auswahlAttrappe(teile: Partial<Record<keyof Selection, unknown>>): Selection {
  return teile as unknown as Selection;
}
