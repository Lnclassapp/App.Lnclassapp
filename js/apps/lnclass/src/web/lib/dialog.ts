/** Ouvre une `Modal` (ou toute `<dialog>`) par son identifiant : une entrée de menu, un bouton placé ailleurs. */
export function openDialog(id: string): void {
  const dialog = document.getElementById(id)
  if (!(dialog instanceof HTMLDialogElement)) return
  dialog.dispatchEvent(new CustomEvent("modal:open"))
  // Une <dialog> sans le composant Modal : ouverture native.
  if (!dialog.open) dialog.showModal()
  focusFirst(dialog)
}

export function closeDialog(id: string): void {
  const dialog = document.getElementById(id)
  if (dialog instanceof HTMLDialogElement) dialog.close()
}

const FIELDS = "input:not([type=hidden]):not([readonly]):not([disabled]), select, textarea, trix-editor"

/**
 * Une seule règle d'auto-focus (UDR-0054) : le premier champ en erreur, sinon le champ déclaré (`autofocus`) ;
 * dans une fenêtre, sinon son premier champ, puis la cible de repli, puis le bouton de fermeture du pied, jamais la croix.
 */
export function focusFirst(root: HTMLElement): void {
  const dialog = root instanceof HTMLDialogElement
  const find = (selector: string) =>
    [...root.querySelectorAll<HTMLElement>(selector)].find((element) => dialog || !element.closest("dialog, [data-autofocus-skip]"))
  const target =
    find('[aria-invalid="true"]') ??
    find("[data-autofocus]") ??
    (dialog ? (find(FIELDS) ?? find("[data-autofocus-fallback]") ?? find("[data-autofocus-footer] [data-close]")) : undefined)
  target?.focus({ preventScroll: false })
  // Un groupe en erreur (fieldset) ne prend pas le focus : il reste dans la fenêtre, sur son premier bouton, comme à l'ouverture.
  if (dialog && !root.contains(document.activeElement)) root.querySelector<HTMLElement>("button:not([disabled])")?.focus()
}
