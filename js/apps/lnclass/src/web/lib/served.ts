/** Posé par le programme d'arrière-plan sur les données d'un écran servies depuis le téléphone. */
export const SAVED_AT_HEADER = "X-Lnclass-Saved-At"
export const SERVED_EVENT = "lnclass:served"
const SERVED_META = 'meta[name="lnclass-offline-served"]'

let latest: string | null | undefined

/** L'écran qui vient d'être lu : sa date de garde s'il vient du téléphone, null s'il vient du serveur. */
export function noteServed(savedAt: string | null): void {
  latest = savedAt
  window.dispatchEvent(new Event(SERVED_EVENT))
}

/** Quand l'écran affiché a été gardé ; null s'il vient du serveur. Avant toute visite, c'est la balise de la page qui le dit. */
export function savedAt(): Date | null {
  const value = latest === undefined ? document.querySelector<HTMLMetaElement>(SERVED_META)?.content : latest
  const date = value ? new Date(value) : null
  return date && !Number.isNaN(date.getTime()) ? date : null
}
