/** Posé par le programme d'arrière-plan sur les données d'un écran servies depuis le téléphone. */
export const SAVED_AT_HEADER = "X-Lnclass-Saved-At"
export const SERVED_EVENT = "lnclass:served"
const SERVED_META = 'meta[name="lnclass-offline-served"]'

let latest: string | null | undefined
const read = new Map<string, string | null>()

/** Un écran vient d'être lu, sans être forcément affiché : le survol d'un lien lit sa page d'avance. */
export function rememberServed(path: string, savedAt: string | null): void {
  read.set(path, savedAt)
}

/** L'écran s'affiche : le bandeau suit sa dernière lecture. Une adresse jamais lue ici (page venue entière du serveur) ne change rien. */
export function showServed(path: string): void {
  const savedAt = read.get(path)
  if (savedAt !== undefined) noteServed(savedAt)
}

/** L'écran affiché : sa date de garde s'il vient du téléphone, null s'il vient du serveur. */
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
