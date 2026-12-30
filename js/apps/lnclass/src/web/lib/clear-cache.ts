import { readStored, store } from "./storage.ts"

const NOTE = "lnclass:clear-cache"

/**
 * Après une déconnexion, le cache HTTP est vidé une fois la page affichée : le vider dure d'autant plus que le téléphone
 * a de fichiers en cache, et personne n'attend. La note reste tant que le serveur n'a pas répondu : la page suivante réessaie,
 * même si l'application a été fermée entre-temps.
 */
export function clearCacheLater(asked: boolean): void {
  if (asked) store("local", NOTE, "1")
  if (asked || readStored("local", NOTE)) {
    import("./clear-cache-request.ts").then((request) => request.clearCache(NOTE)).catch(console.error)
  }
}
