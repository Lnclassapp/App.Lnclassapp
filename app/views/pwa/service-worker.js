// ⚡ FRONT · pwa/service-worker — réseau d'abord ; garde les pages que le serveur marque « Lnclass-Offline: keep », par clé d'appareil ; lancement de l'app sans attendre le serveur
// Rôle : page « Pas de connexion », assets digérés, pages de compte déjà ouvertes (60 par clé, 30 jours) servies si le réseau échoue ; au lancement (« /?source=app »), droit à l'accueil retenu du compte, et sa page gardée servie tout de suite ; oubli de la clé (forget) ; notifications Web Push (push, notificationclick)
// ADR  : hors-connexion pages ouvertes et copies synchronisées (§4.2, §4.3, amendement demarrage-app, menace P1, P2, P3, P6), 0082 (§4.2 amendé, §4.3), 0049, 0076, 0146 (§4.4), XXXX journal d'événements (§4.3 : push_opened)
// <N> augmente à chaque modification de public/offline.html ou de public/offline.css (ADR-0082 §4.2).
const CACHE = "lnclass-offline-v3"
const ASSETS = "lnclass-assets-v1"
const STATE = "lnclass-state-v1"
const PAGES_PREFIX = "lnclass-pages-"
const OFFLINE_FILES = ["/offline.html", "/offline.css", "/icon-192.png"]
const KEEP_HEADER = "Lnclass-Offline"
const SAVED_AT = "X-Lnclass-Saved-At"
const KEY_URL = "/__lnclass/key"
const HOME_URL = "/__lnclass/home"
// Chantier demarrage-app : l'icône ouvre « /?source=app » (manifest) ; le paramètre suit le lancement jusqu'à l'accueil, où le serveur date l'ouverture.
const LAUNCH_PARAM = "source"
const LAUNCH_SOURCE = "app"
const LAUNCH_SERVED = "lnclass-launch-served"
const KEY_PATTERN = /^[0-9a-f]{16}$/
const PAGE_KEY = /<meta name="lnclass-offline-key" content="([0-9a-f]{16})"/
const DIGESTED_ASSET = /^\/assets\/.+-(?:[0-9a-f]{7,}|[A-Za-z0-9]{8}\.digested)\.[a-z0-9]+$/ // Propshaft (-<hex>.ext) et chunks esbuild déjà digérés (-<HASH>.digested.js)
const MAX_PAGES = 60
const MAX_ASSETS = 200
const MAX_AGE_MS = 30 * 24 * 3600 * 1000

let currentKey = null
// Clés oubliées (déconnexion, arrivée non connectée) : plus rien n'est gardé sous elles tant que la page ne les redonne pas.
const forgotten = new Set()
let persistAsked = false

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(OFFLINE_FILES)).then(() => self.skipWaiting()))
})

// Les versions anciennes sont purgées ; les caches de pages (un par clé) se purgent depuis la page (changement de clé), et par le programme lui-même (message ou en-tête « forget »).
self.addEventListener("activate", (event) => {
  const kept = [CACHE, ASSETS, STATE]
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => !kept.includes(key) && !key.startsWith(PAGES_PREFIX)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})

// La page dit quelle clé d'appareil est la sienne ; elle est rangée pour survivre à l'arrêt du programme.
self.addEventListener("message", (event) => {
  const data = event.data
  if (data?.type === "lnclass:forget" && typeof data.key === "string" && KEY_PATTERN.test(data.key)) return event.waitUntil(forget(data.key))
  if (data?.type !== "lnclass:key" || typeof data.key !== "string" || !KEY_PATTERN.test(data.key)) return

  forgotten.delete(data.key)
  currentKey = data.key
  event.waitUntil(
    caches.open(STATE).then((cache) => cache.put(KEY_URL, new Response(data.key))).catch((error) => console.error("lnclass: clé non rangée", error))
  )
})

self.addEventListener("fetch", (event) => {
  const { request } = event
  if (request.method !== "GET") return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (DIGESTED_ASSET.test(url.pathname)) return event.respondWith(assetFirst(event))
  // Un frame Turbo rend un morceau de page : jamais gardé ni servi à la place de la page entière.
  if (!wantsHtml(request) || request.headers.get("Turbo-Frame")) return

  if (request.mode === "navigate" && url.searchParams.get(LAUNCH_PARAM) === LAUNCH_SOURCE) {
    return event.respondWith(url.pathname === "/" ? launch(event) : launchHome(event, url))
  }
  event.respondWith(networkFirst(event))
})

// Chantier demarrage-app, point 2 : l'icône ouvre « / », que le serveur renvoie vers l'accueil du compte (un aller-retour de plus).
// L'accueil où ce renvoi a mené la dernière fois est retenu sous la clé : le lancement suivant y va directement, par une
// redirection faite ici, sans réseau. Sans clé ni accueil retenu, « / » part au serveur, et son renvoi est retenu.
async function launch(event) {
  const key = await loadKey()
  const home = key && (await loadHome(key))
  if (home) return Response.redirect(new URL(`${home}?${LAUNCH_PARAM}=${LAUNCH_SOURCE}`, self.location.origin).href, 302)

  const response = await networkFirst(event)
  event.waitUntil(rememberHome(key, response).catch((error) => console.error("lnclass: accueil non retenu", error)))
  return response
}

// Point 1 : l'accueil gardé sous la clé courante est servi tout de suite, marqué « lnclass-launch-served » ; la page se
// recharge alors elle-même au serveur (offline-launch), qui date l'ouverture. Sans page gardée : réseau d'abord ; un
// renvoi du serveur (rôle changé, compte en attente) déplace l'accueil retenu.
async function launchHome(event, url) {
  const key = await loadKey()
  const hit = key && (await cachedPage(event.request, LAUNCH_SERVED))
  if (hit) return hit

  const response = await networkFirst(event)
  if (response.redirected) event.waitUntil(rememberHome(key, response).catch((error) => console.error("lnclass: accueil non retenu", error)))
  return response
}

// L'accueil retenu est le chemin où a fini un lancement redirigé, sur la même origine, hors de « / », sous la clé encore
// courante. Une réponse non redirigée (page publique d'un visiteur) efface l'accueil retenu.
async function rememberHome(key, response) {
  if (!key || !stillCurrent(key)) return

  const state = await caches.open(STATE)
  const target = response.redirected && response.url ? new URL(response.url) : null
  if (!target || target.origin !== self.location.origin || target.pathname === "/") return state.delete(`${HOME_URL}/${key}`)

  await state.put(`${HOME_URL}/${key}`, new Response(target.pathname))
}

async function loadHome(key) {
  const stored = await (await caches.open(STATE)).match(`${HOME_URL}/${key}`)
  const home = stored ? await stored.text() : null
  return home && home.startsWith("/") && !home.startsWith("//") ? home : null
}

// Une page est gardée et cherchée sans le paramètre de lancement : « /student?source=app » est « /student ».
function pageUrl(value) {
  const url = new URL(value)
  url.searchParams.delete(LAUNCH_PARAM)
  return url.href
}

// Navigation ou visite Turbo (un fetch) : les deux demandent du HTML.
function wantsHtml(request) {
  return request.mode === "navigate" || (request.headers.get("Accept") || "").includes("text/html")
}

async function networkFirst(event) {
  const { request } = event
  let response
  try {
    response = await fetch(request)
  } catch {
    return (await cachedPage(request)) || offlineFallback()
  }
  if (response.headers.get(KEEP_HEADER) === "forget") event.waitUntil(forget().catch((error) => console.error("lnclass: oubli de la clé incomplet", error)))
  if (keepable(response)) event.waitUntil(keepPage(request, response.clone()).catch((error) => console.error("lnclass: page non gardée", error)))
  return response
}

// Oublier une clé (message de la page à la déconnexion, ou réponse « forget » d'un visiteur non connecté) : synchrone pour la mémoire,
// puis le cache de pages et la clé rangée sont supprimés. Sans clé donnée, c'est la clé courante.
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
  await caches.delete(PAGES_PREFIX + key)
}

// Le serveur décide seul (menace P6) : en-tête « keep », 200, non redirigée, sans no-store.
function keepable(response) {
  return response.status === 200 && !response.redirected && response.headers.get(KEEP_HEADER) === "keep" &&
    !/no-store/i.test(response.headers.get("Cache-Control") || "")
}

async function loadKey() {
  if (currentKey) return currentKey

  const cache = await caches.open(STATE)
  const stored = await cache.match(KEY_URL)
  const key = stored ? await stored.text() : null
  currentKey = key && KEY_PATTERN.test(key) && !forgotten.has(key) ? key : null
  return currentKey
}

// Gardée sous la clé courante seulement, et seulement si la meta de la page porte cette même clé (menace P2).
async function keepPage(request, response) {
  const key = await loadKey()
  if (!key) return

  const body = await response.text()
  if (body.match(PAGE_KEY)?.[1] !== key) return

  // La clé a pu être oubliée ou changée pendant la lecture du corps : on abandonne avant d'ouvrir (donc de recréer) le cache.
  if (!stillCurrent(key)) return

  const cache = await caches.open(PAGES_PREFIX + key)
  if (!stillCurrent(key)) return caches.delete(PAGES_PREFIX + key)

  const headers = { "Content-Type": response.headers.get("Content-Type") || "text/html; charset=utf-8", [SAVED_AT]: new Date().toISOString() }
  await cache.put(pageUrl(request.url), new Response(body, { status: 200, headers }))
  if (!stillCurrent(key)) return caches.delete(PAGES_PREFIX + key)

  await trim(cache, MAX_PAGES)
  askPersistence()
}

function stillCurrent(key) {
  return currentKey === key && !forgotten.has(key)
}

// L'ordre de Cache.keys() est celui de l'insertion : les premières sont les plus anciennes.
async function trim(cache, max) {
  const keys = await cache.keys()
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((entry) => cache.delete(entry.url)))
}

// Une seule fois par démarrage du programme ; un refus ne change rien.
function askPersistence() {
  if (persistAsked) return

  persistAsked = true
  Promise.resolve(self.navigator?.storage?.persist?.()).catch(() => {})
}

// `marker` : « lnclass-offline-served » (réseau en échec : bandeau « Hors ligne ») ou « lnclass-launch-served » (lancement de l'app).
async function cachedPage(request, marker = "lnclass-offline-served") {
  const key = await loadKey()
  if (!key || !(await caches.has(PAGES_PREFIX + key))) return null

  const cache = await caches.open(PAGES_PREFIX + key)
  const url = pageUrl(request.url)
  const hit = await cache.match(url)
  if (!hit) return null

  const savedAt = Date.parse(hit.headers.get(SAVED_AT))
  if (Number.isNaN(savedAt) || Date.now() - savedAt > MAX_AGE_MS) {
    await cache.delete(url)
    return null
  }
  return served(hit, new Date(savedAt).toISOString(), marker)
}

// La page dit elle-même qu'elle vient du cache, et pourquoi, par une meta posée juste après <head>.
async function served(hit, savedAt, marker) {
  const meta = `<meta name="${marker}" content="${savedAt}">`
  const html = await hit.text()
  const body = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (head) => head + meta) : meta + html
  return new Response(body, { status: 200, headers: { "Content-Type": hit.headers.get("Content-Type") || "text/html; charset=utf-8" } })
}

async function offlineFallback() {
  const cache = await caches.open(CACHE)
  return (await cache.match("/offline.html")) || Response.error()
}

// Un asset digéré porte son empreinte dans son nom : cache d'abord, jamais périmé.
async function assetFirst(event) {
  const { request } = event
  const cache = await caches.open(ASSETS)
  const hit = await cache.match(request.url)
  if (hit) return hit

  const response = await fetch(request)
  if (response.status === 200 && !response.redirected) {
    event.waitUntil(cache.put(request.url, response.clone()).then(() => trim(cache, MAX_ASSETS)).catch((error) => console.error("lnclass: asset non gardé", error)))
  }
  return response
}

// Notifications Web Push (notifications-push, ADR §4.4) : le serveur envoie { title, body, url, tag } ; le texte vient d'un gabarit fermé.
self.addEventListener("push", (event) => {
  const data = pushPayload(event)
  if (!data) return

  const options = { body: data.body, icon: "/icon-192.png", tag: data.tag, data: { url: sameOriginUrl(data.url) || self.location.origin + "/" } }
  event.waitUntil(self.registration.showNotification(data.title, options))
})

function pushPayload(event) {
  try {
    const data = event.data?.json()
    return typeof data?.title === "string" && typeof data.body === "string" ? data : null
  } catch {
    return null
  }
}

// Un toucher ferme la notification ; il n'ouvre que la même origine, et reprend l'onglet déjà ouvert sur cette URL.
self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const target = sameOriginUrl(event.notification.data?.url)
  if (!target) return

  const sendKey = new URL(target).searchParams.get("push")
  if (sendKey) event.waitUntil(reportOpened(sendKey))
  event.waitUntil(focusOrOpen(target))
})

// Journal d'événements (chantier dashboard-aarrr, ADR XXXX §4.3) : le clic rend au serveur son nom et la clé d'envoi, rien d'autre ; le serveur
// vérifie qu'elle est celle de l'élève connecté. Un échec n'empêche jamais d'ouvrir la page.
async function reportOpened(sendKey) {
  try {
    await fetch("/analytics/browser-events", {
      method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "push_opened", delivery: sendKey })
    })
  } catch {
    // Hors ligne ou serveur indisponible : l'ouverture n'est pas comptée, la page s'ouvre.
  }
}

async function focusOrOpen(target) {
  const open = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).find((client) => client.url === target)
  return open ? open.focus() : self.clients.openWindow(target)
}

// → l'URL absolue si elle est de la même origine que le programme, sinon null (jamais d'autre origine, ni « javascript: »).
function sameOriginUrl(value) {
  if (typeof value !== "string") return null

  try {
    const url = new URL(value, self.location.origin)
    return url.origin === self.location.origin ? url.href : null
  } catch {
    return null
  }
}
