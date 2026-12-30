// Programme d'arrière-plan : réseau d'abord ; garde les écrans que le serveur marque « Lnclass-Offline: keep », par clé d'appareil,
// ouvre l'application installée sans attendre le serveur, et montre les notifications. Sans dépendance ni étape de build.
// Le numéro augmente à chaque changement de offline.html, de offline.css ou de offline.js.
const CACHE = "lnclass-offline-v4"
const ASSETS = "lnclass-assets-v2"
/** Celui de Rails, relu sans être rempli : les fichiers des pages que Rails a laissées dans le téléphone. */
const RAILS_ASSETS = "lnclass-assets-v1"
const STATE = "lnclass-state-v1"
const PAGES_PREFIX = "lnclass-pages-"
const OFFLINE_FILES = ["/offline.html", "/offline.css", "/offline.js", "/icon-192.png"]
const KEEP_HEADER = "Lnclass-Offline"
const KEY_HEADER = "Lnclass-Offline-Key"
const SAVED_AT = "X-Lnclass-Saved-At"
/** Une page gardée par ce programme : celui de Rails remplit le même cache, sans cette marque. */
const FROM_NODE = "X-Lnclass-Node"
const KEY_URL = "/__lnclass/key"
const HOME_URL = "/__lnclass/home"
// L'icône ouvre « /?source=app » (manifest) ; le paramètre suit le lancement jusqu'à l'accueil, où le serveur date l'ouverture.
const LAUNCH_PARAM = "source"
const LAUNCH_SOURCE = "app"
const LAUNCH_SERVED = "lnclass-launch-served"
/** Le bandeau « Hors ligne », caché et vide, tel que le serveur l'écrit (components/offline-banner.tsx). */
const BANNER = /(<div id="offline_status") hidden=""([^>]* data-kept="([^"]*)"[^>]*>)(.*?)<span><\/span>/s
/** L'écran à ouvrir depuis une page gardée. */
const NEXT_PARAM = "lnclass_next"
const API = "/api"
const KEY_PATTERN = /^[0-9a-f]{16}$/
const PAGE_KEY = /<meta name="lnclass-offline-key" content="([0-9a-f]{16})"/
const PAGE_ASSETS = /\/assets\/[\w.-]+\.(?:js|css|woff2)|\/icons\/[\w.-]+\.svg\?v=[\w.-]+/g
const MAX_PAGES = 60
const MAX_ASSETS = 200
const MAX_AGE_MS = 30 * 24 * 3600 * 1000

let currentKey = null
// Clés oubliées (déconnexion, arrivée non connectée) : plus rien n'est gardé sous elles tant que la page ne les redonne pas.
const forgotten = new Set()
// Les lancements que le serveur renvoie ailleurs : le navigateur suit lui-même, avec le même identifiant de page à chaque pas.
const launching = new Set()
let persistAsked = false

const report = (what) => (error) => console.error(`lnclass : ${what}`, error)

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(OFFLINE_FILES))
      .then(() => self.skipWaiting()),
  )
})

// Les versions anciennes partent. Les pages (un cache par clé) se purgent depuis la page ou sur « forget » ; celles de Rails restent, avec leurs
// fichiers : sans réseau, l'élève n'a qu'elles tant qu'il n'a pas rouvert ses écrans ici.
self.addEventListener("activate", (event) => {
  const kept = [CACHE, ASSETS, RAILS_ASSETS, STATE]
  event.waitUntil(
    caches
      .keys()
      .then((names) => {
        const isOld = (name) => !kept.includes(name) && !name.startsWith(PAGES_PREFIX)
        return Promise.all(names.filter(isOld).map((name) => caches.delete(name)))
      })
      .then(() => self.clients.claim()),
  )
})

// La page dit quelle clé d'appareil est la sienne ; elle est rangée pour survivre à l'arrêt du programme.
self.addEventListener("message", (event) => {
  const { type, key } = event.data ?? {}
  if (typeof key !== "string" || !KEY_PATTERN.test(key)) return
  if (type === "lnclass:forget") event.waitUntil(forget(key))
  if (type !== "lnclass:key") return
  forgotten.delete(key)
  currentKey = key
  event.waitUntil(
    caches
      .open(STATE)
      .then((cache) => cache.put(KEY_URL, new Response(key)))
      .catch(report("clé non rangée")),
  )
  event.waitUntil(learnHome(key).catch(report("accueil non demandé")))
})

self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== "GET" || url.origin !== self.location.origin) return
  // Le contenu d'un fichier à empreinte ne change jamais ; les images et les icônes portent la leur en paramètre.
  if (url.pathname.startsWith("/assets/") || (/^\/(images|icons)\//.test(url.pathname) && url.searchParams.has("v")))
    return event.respondWith(assetFirst(event))
  if (OFFLINE_FILES.includes(url.pathname)) return event.respondWith(fetch(request).catch(() => offlineFile(url.pathname)))
  if (isData(request)) return event.respondWith(dataFirst(event))
  if (!wantsHtml(request)) return
  if (request.mode === "navigate" && fromLaunch(request)) return event.respondWith(url.pathname === "/" ? launch(event) : launchHome(event))
  event.respondWith(networkFirst(event))
})

const wantsHtml = (request) => request.mode === "navigate" || accepts(request, "text/html")
/** Une visite dans l'application ne demande que les données de l'écran, à la même adresse sous /api. */
const isData = (request) => new URL(request.url).pathname.startsWith(`${API}/`) && accepts(request, "application/json")
const fromLaunch = ({ url }) => new URL(url).searchParams.get(LAUNCH_PARAM) === LAUNCH_SOURCE
const accepts = (request, type) => (request.headers.get("Accept") || "").includes(type)

// L'icône ouvre « / », que le serveur renvoie vers l'accueil du compte. L'accueil où ce renvoi a mené la dernière fois est retenu sous la
// clé : le lancement suivant y va par une redirection faite ici, sans réseau.
async function launch(event) {
  const key = await loadKey()
  const home = key && (await loadHome(key))
  return home ? Response.redirect(`${self.location.origin}${home}?${LAUNCH_PARAM}=${LAUNCH_SOURCE}`, 302) : networkFirst(event)
}

// L'accueil gardé est servi tout de suite, marqué « lnclass-launch-served » ; la page se relit alors elle-même au serveur, qui date
// l'ouverture. Un renvoi du serveur (rôle changé, compte en attente) déplace l'accueil retenu.
const launchHome = async (event) => (await cachedPage(event.request, LAUNCH_SERVED)) || networkFirst(event)

/** Une navigation renvoyée ailleurs est illisible (« opaqueredirect ») : l'accueil est l'adresse de la première réponse lisible. */
function followLaunch({ request, resultingClientId: page }, response) {
  if (isData(request) || !(fromLaunch(request) || launching.has(page))) return
  if (response.type === "opaqueredirect") {
    if (page) launching.add(page)
    return
  }
  launching.delete(page)
  return loadKey().then((key) => rememberHome(key, response))
}

/** À la connexion, rien n'est encore gardé : l'accueil est demandé une fois, pour que l'icône l'ouvre même si le réseau part ensuite. */
async function learnHome(key) {
  if (await loadHome(key)) return
  const response = await fetch("/", { headers: { Accept: "text/html" } })
  await rememberHome(key, response)
  if (isKept(response)) await keepPage({ url: response.url, headers: new Headers() }, response)
}

/** Sous la clé pour laquelle il a été demandé. Une panne ne dit rien de l'accueil ; un refus ou « / » (page publique) l'efface. */
async function rememberHome(key, response) {
  if (!key || response.status >= 500) return
  const state = await caches.open(STATE)
  const { origin, pathname } = new URL(response.url)
  const isHome = response.status === 200 && origin === self.location.origin && pathname !== "/"
  if (isHome) await state.put(`${HOME_URL}/${key}`, new Response(pathname))
  if (!isHome || !stillCurrent(key)) await state.delete(`${HOME_URL}/${key}`)
}

async function loadHome(key) {
  const stored = await (await caches.open(STATE)).match(`${HOME_URL}/${key}`)
  const home = stored ? await stored.text() : null
  return home?.startsWith("/") && !home.startsWith("//") ? home : null
}

/** Une page est gardée et cherchée sans les paramètres d'ouverture. */
function pageUrl(value) {
  const url = new URL(value)
  url.searchParams.delete(LAUNCH_PARAM)
  url.searchParams.delete(NEXT_PARAM)
  return url.href
}

async function networkFirst(event) {
  const { request } = event
  let response
  try {
    response = await fetch(request)
  } catch {
    return (await cachedPage(request)) || (await throughKeptPage(request)) || (await offlineFile("/offline.html"))
  }
  learn(event, response)
  return response
}

/** Sans réseau ni données gardées, l'appel échoue : la page demande alors le document entier. */
async function dataFirst(event) {
  const { request } = event
  let response
  try {
    response = await fetch(request)
  } catch {
    const kept = await keptEntry(request)
    return kept ? servedAs(await kept.hit.text(), kept) : Response.error()
  }
  learn(event, response)
  return response
}

/** Ce que dit une réponse du réseau : un visiteur (« forget », ou 401 de l'API) fait oublier la clé ; « keep » fait garder l'écran. */
function learn(event, response) {
  const isVisitor = isData(event.request) && response.status === 401
  if (isVisitor || response.headers.get(KEEP_HEADER) === "forget") event.waitUntil(forget().catch(report("oubli de la clé incomplet")))
  event.waitUntil(followLaunch(event, response)?.catch(report("accueil non retenu")))
  if (keepable(response)) event.waitUntil(keepPage(event.request, response.clone()).catch(report("écran non gardé")))
}

// Oublier une clé : synchrone pour la mémoire, puis le cache de pages et la clé rangée sont supprimés. Sans clé donnée, la clé courante.
async function forget(requested) {
  const key = requested || (await loadKey())
  if (!key) return
  forgotten.add(key)
  const wasCurrent = currentKey === key
  if (wasCurrent) currentKey = null
  await caches.delete(PAGES_PREFIX + key)
  const state = await caches.open(STATE)
  const stored = await state.match(KEY_URL)
  if (wasCurrent || (stored && (await stored.text()) === key)) await state.delete(KEY_URL)
  await state.delete(`${HOME_URL}/${key}`)
  // Une page en cours d'écriture a pu recréer le cache.
  await caches.delete(PAGES_PREFIX + key)
}

/** Le serveur décide seul : en-tête « keep », 200, sans no-store ; et l'adresse demandée est celle de l'écran. */
const keepable = (response) => !response.redirected && isKept(response)
const isKept = (response) =>
  response.status === 200 && response.headers.get(KEEP_HEADER) === "keep" && !/no-store/i.test(response.headers.get("Cache-Control") || "")

async function loadKey() {
  if (currentKey) return currentKey
  const stored = await (await caches.open(STATE)).match(KEY_URL)
  const key = stored ? await stored.text() : null
  currentKey = key && KEY_PATTERN.test(key) && !forgotten.has(key) ? key : null
  return currentKey
}

/** Gardé sous la clé courante seulement, et seulement si l'écran porte cette même clé. */
async function keepPage(request, response) {
  const key = await loadKey()
  if (!key) return
  const body = await response.text()
  const isPage = !isData(request)
  if ((isPage ? body.match(PAGE_KEY)?.[1] : response.headers.get(KEY_HEADER)) !== key) return
  // Une redirection de l'API est un 200 : ce n'est pas un écran.
  if (!isPage && typeof JSON.parse(body)?.redirect === "string") return
  // La clé a pu être oubliée ou changée pendant la lecture du corps : on abandonne avant d'ouvrir (donc de recréer) le cache.
  if (!stillCurrent(key)) return
  const cache = await caches.open(PAGES_PREFIX + key)
  if (!stillCurrent(key)) return caches.delete(PAGES_PREFIX + key)
  const headers = {
    "Content-Type": response.headers.get("Content-Type") || "text/html; charset=utf-8",
    [SAVED_AT]: new Date().toISOString(),
    [FROM_NODE]: "1",
  }
  await cache.put(pageUrl(request.url), new Response(body, { status: 200, headers }))
  if (!stillCurrent(key)) return caches.delete(PAGES_PREFIX + key)
  await trim(cache, MAX_PAGES, ({ url }) => isDataUrl(url) !== isPage)
  askPersistence()
  if (isPage) await keepAssets(body)
}

const isDataUrl = (url) => new URL(url).pathname.startsWith(`${API}/`)

/** Une page demandée d'avance (la copie hors ligne) n'a pas chargé ses fichiers : sans eux, elle s'afficherait sans répondre. */
async function keepAssets(body) {
  const cache = await caches.open(ASSETS)
  for (const path of new Set(body.match(PAGE_ASSETS))) {
    const url = self.location.origin + path
    if (await cache.match(url)) continue
    const response = await fetch(url)
    if (response.status === 200 && !response.redirected) await cache.put(url, response)
  }
  await trim(cache, MAX_ASSETS)
}

const stillCurrent = (key) => currentKey === key && !forgotten.has(key)

/** L'ordre de Cache.keys() est celui de l'insertion : les premières entrées sont les plus anciennes. */
async function trim(cache, max, counts = () => true) {
  const entries = (await cache.keys()).filter(counts)
  await Promise.all(entries.slice(0, Math.max(0, entries.length - max)).map((entry) => cache.delete(entry.url)))
}

/** Une seule fois par démarrage du programme ; un refus ne change rien. */
function askPersistence() {
  if (persistAsked) return
  persistAsked = true
  Promise.resolve(self.navigator?.storage?.persist?.()).catch(() => {})
}

/** Ce qui est gardé pour cette adresse sous la clé courante, et quand ; plus de 30 jours, c'est retiré. */
async function keptEntry({ url: requested }) {
  const key = await loadKey()
  if (!key || !(await caches.has(PAGES_PREFIX + key))) return null
  const cache = await caches.open(PAGES_PREFIX + key)
  const url = pageUrl(requested)
  const hit = await cache.match(url)
  if (!hit) return null
  const savedAt = Date.parse(hit.headers.get(SAVED_AT))
  if (Number.isNaN(savedAt) || Date.now() - savedAt > MAX_AGE_MS) {
    await cache.delete(url)
    return null
  }
  return { cache, hit, savedAt: new Date(savedAt).toISOString() }
}

const servedAs = (body, { hit, savedAt }) =>
  new Response(body, {
    status: 200,
    headers: { "Content-Type": hit.headers.get("Content-Type") || "text/html; charset=utf-8", [SAVED_AT]: savedAt },
  })

/** La page gardée dit pourquoi elle l'est, par une balise : réseau coupé (bandeau « Hors ligne ») ou lancement de l'application. */
async function cachedPage(request, marker = "lnclass-offline-served") {
  const kept = await keptEntry(request)
  if (!kept) return null
  const meta = `<meta name="${marker}" content="${kept.savedAt}">`
  const page = await kept.hit.text()
  const html = marker === LAUNCH_SERVED ? page : withBanner(page, new Date(kept.savedAt))
  return servedAs(/<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (head) => head + meta) : meta + html, kept)
}

/** Le bandeau « Hors ligne » est déjà dans la page servie : posé après elle, il ferait descendre l'écran sous le doigt. */
function withBanner(html, date) {
  const values = { day: date.getDate(), month: date.getMonth() + 1, hour: date.getHours(), minute: date.getMinutes() }
  return html.replace(BANNER, (_match, start, attributes, text, icon) => {
    const filled = text.replace(/%\{(\w+)\}/g, (_mark, name) => String(values[name]).padStart(2, "0"))
    return `${start}${attributes}${icon}<span>${filled}</span>`
  })
}

/** Un écran ouvert dans l'application n'a laissé que ses données : une page gardée s'ouvre et y mène. */
async function throughKeptPage(request) {
  const url = new URL(pageUrl(request.url))
  if (request.mode !== "navigate" || new URL(request.url).searchParams.has(NEXT_PARAM)) return null
  const path = url.pathname + url.search
  const kept = await keptEntry({ url: `${url.origin}${API}${path}` })
  const page = kept && (await lastNodePage(kept.cache))
  if (!page) return null
  const target = new URL(page.url)
  target.searchParams.set(NEXT_PARAM, path)
  return Response.redirect(target.href, 302)
}

/** Une page de Rails ne connaît pas NEXT_PARAM : elle s'ouvrirait à la place de l'écran demandé. */
async function lastNodePage(cache) {
  for (const entry of (await cache.keys()).filter(({ url }) => !isDataUrl(url)).reverse())
    if ((await cache.match(entry.url))?.headers.has(FROM_NODE)) return entry
  return null
}

const offlineFile = async (path) => (await (await caches.open(CACHE)).match(path)) || Response.error()

const railsAsset = async (url) => (await caches.has(RAILS_ASSETS)) && (await (await caches.open(RAILS_ASSETS)).match(url))

async function assetFirst(event) {
  const { request } = event
  const cache = await caches.open(ASSETS)
  const hit = (await cache.match(request.url)) || (await railsAsset(request.url))
  if (hit) return hit
  const response = await fetch(request)
  if (response.status === 200 && !response.redirected)
    event.waitUntil(
      cache
        .put(request.url, response.clone())
        .then(() => trim(cache, MAX_ASSETS))
        .catch(report("fichier non gardé")),
    )
  return response
}

self.addEventListener("push", (event) => {
  const data = pushPayload(event)
  if (!data) return
  const options = {
    body: data.body,
    icon: "/icon-192.png",
    tag: data.tag,
    data: { url: sameOriginUrl(data.url) || `${self.location.origin}/` },
  }
  event.waitUntil(self.registration.showNotification(data.title, options))
})

function pushPayload(event) {
  try {
    const data = event.data?.json()
    return typeof data?.title === "string" && typeof data.body === "string" ? data : null
  } catch (error) {
    console.warn("lnclass : notification illisible", error)
    return null
  }
}

// Un toucher ferme la notification ; il n'ouvre que la même origine, et reprend l'onglet déjà ouvert à cette adresse.
self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const target = sameOriginUrl(event.notification.data?.url)
  if (!target) return
  const delivery = new URL(target).searchParams.get("push")
  if (delivery) event.waitUntil(reportOpened(delivery))
  event.waitUntil(focusOrOpen(target))
})

/** Le clic rend au serveur le nom de l'événement et la clé d'envoi, rien d'autre ; un échec n'empêche pas d'ouvrir la page. */
const reportOpened = (delivery) =>
  fetch(`${API}/analytics/browser-events`, {
    method: "POST",
    credentials: "same-origin",
    keepalive: true,
    headers: { "Content-Type": "application/json", "X-Lnclass-Request": "1" },
    body: JSON.stringify({ name: "push_opened", delivery }),
  }).catch((error) => console.warn("lnclass : ouverture non comptée", error))

async function focusOrOpen(target) {
  const open = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).find((client) => client.url === target)
  return open ? open.focus() : self.clients.openWindow(target)
}

/** L'adresse absolue si elle est de notre origine, sinon null (jamais un autre site, ni « javascript: »). */
function sameOriginUrl(value) {
  if (typeof value !== "string" || !URL.canParse(value, self.location.origin)) return null
  const url = new URL(value, self.location.origin)
  return url.origin === self.location.origin ? url.href : null
}
