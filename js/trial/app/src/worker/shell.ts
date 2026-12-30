// L'app sur le téléphone : ses fichiers, version par version. Une version est gardée entière ou pas du tout.
export type ShellFile = {
  url: string
  /** sha256 du fichier : si le serveur change de version pendant l'installation, tout est refusé plutôt que mélangé. */
  integrity: string
  /** Le nom porte l'empreinte : le contenu de cette adresse ne change jamais. */
  hashed: boolean
}
export type Precache = { version: string; files: ShellFile[] }

/** La page unique de l'app, à toutes les adresses. */
export const SHELL_URL = "/"
export const PREFIX = "lnclass-trial-shell-"
const ASSETS = "/assets/"
/** Ces adresses vont toujours au serveur : leurs réponses ne sont ni gardées ni même regardées ici. */
const SERVER_ONLY = ["/api/", "/trial", "/up"]
const ANY = { ignoreVary: true }

export type ShellDeps = {
  precache: Precache
  origin: string
  caches: CacheStorage
  fetch: (request: Request) => Promise<Response>
  /** Le nombre de pages ouvertes, à jour ou non. */
  openPages: () => Promise<number>
}

const OFFLINE_PAGE = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Lnclass essai</title><body style="font-family:system-ui;padding:2rem;text-align:center">
<h1>Pas de connexion</h1><p>Rouvre l'app quand tu auras du réseau. Tes copies sont gardées.</p>`

export function createShell({ precache, origin, caches, fetch, openPages }: ShellDeps) {
  const name = PREFIX + precache.version
  const known = new Set(precache.files.map((file) => file.url))

  async function add(cache: Cache, { url, integrity, hashed }: ShellFile): Promise<void> {
    // Un fichier déjà là dans la version d'avant ne se télécharge pas deux fois : le forfait de l'élève compte.
    const earlier = hashed ? await caches.match(url, ANY) : undefined
    const response = earlier ?? (await fetch(new Request(new URL(url, origin), { integrity, cache: hashed ? "default" : "reload" })))
    // Le navigateur refuse de servir une réponse redirigée à une navigation : mieux vaut échouer ici.
    if (!response.ok || response.redirected) throw new Error(`${url} : ${response.status}${response.redirected ? " redirigé" : ""}`)
    await cache.put(url, response)
  }

  /** Une page de l'ancienne version encore ouverte peut réclamer ses fichiers : on ne balaie que s'il n'y en a plus aucune. */
  async function sweep(): Promise<void> {
    if ((await openPages()) > 0) return
    const old = (await caches.keys()).filter((key) => key.startsWith(PREFIX) && key !== name)
    await Promise.all(old.map((key) => caches.delete(key)))
  }

  async function shellPage(request: Request): Promise<Response> {
    const kept = await (await caches.open(name)).match(SHELL_URL, ANY)
    if (kept) return kept
    try {
      return await fetch(request)
    } catch {
      return new Response(OFFLINE_PAGE, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } })
    }
  }

  async function asset(request: Request): Promise<Response> {
    const kept = await caches.match(request, ANY)
    if (kept) return kept
    const response = await fetch(request)
    if (response.ok && !response.redirected) await (await caches.open(name)).put(request, response.clone())
    return response
  }

  return {
    async install(): Promise<void> {
      const cache = await caches.open(name)
      try {
        await Promise.all(precache.files.map((file) => add(cache, file)))
      } catch (error) {
        await caches.delete(name)
        throw error
      }
    },

    activate: sweep,
    sweep,

    /** null : le service worker ne s'en mêle pas, la requête suit son chemin habituel. */
    respond(request: Request): Promise<Response> | null {
      const url = new URL(request.url)
      if (request.method !== "GET" || url.origin !== origin) return null
      if (SERVER_ONLY.some((start) => url.pathname.startsWith(start))) return null
      const isFile = /\.[a-z0-9]+$/i.test(url.pathname)
      if (request.mode === "navigate" && !isFile) return shellPage(request)
      return url.pathname.startsWith(ASSETS) || (isFile && known.has(url.pathname)) ? asset(request) : null
    },
  }
}
