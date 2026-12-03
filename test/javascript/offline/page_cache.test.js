// hors-connexion, Lot A, CA-3 (ADR §4.3, menace P2, P3, P6) : le programme d'arrière-plan, chargé dans un `vm` avec `caches` et `fetch` simulés.
// Lancer : node --test test/javascript/offline/page_cache.test.js
import { test, beforeEach } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import vm from "node:vm"

const SOURCE = fs.readFileSync(new URL("../../../app/views/pwa/service-worker.js", import.meta.url), "utf8")
const ORIGIN = "https://lnclass.test"
const KEY = "0123456789abcdef"
const OTHER = "fedcba9876543210"
const DAY = 86_400_000

// Un Cache Storage minimal : l'ordre d'insertion est celui de Cache.keys(), remettre une URL la place en dernier.
function createCaches() {
  const stores = new Map()
  const idOf = (url) => new URL(String(url?.url ?? url), ORIGIN).href
  const cacheOf = (rows) => ({
    async match(url) { const hit = rows.get(idOf(url)); return hit ? hit.clone() : undefined },
    async put(url, response) { const id = idOf(url); rows.delete(id); rows.set(id, response) },
    async delete(url) { return rows.delete(idOf(url)) },
    async keys() { return [ ...rows.keys() ].map((url) => ({ url })) },
    async addAll(urls) { for (const url of urls) rows.set(ORIGIN + url, new Response(`file ${url}`)) },
  })
  return {
    stores,
    async open(name) { if (!stores.has(name)) stores.set(name, new Map()); return cacheOf(stores.get(name)) },
    async has(name) { return stores.has(name) },
    async delete(name) { return stores.delete(name) },
    async keys() { return [ ...stores.keys() ] },
  }
}

let caches, network, listeners, persistCalls, worker

// Charge le programme dans un contexte neuf, sur les `caches` donnés (un redémarrage du programme garde les caches).
function boot(sharedCaches = caches) {
  listeners = {}
  persistCalls = 0
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (name, fn) => { listeners[name] = fn },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    navigator: { storage: { persist: async () => { persistCalls += 1; return true } } },
  }
  const context = vm.createContext({ self, caches: sharedCaches, fetch: (request) => network(request), Response, Headers, URL, Date, console, Promise })
  vm.runInContext(SOURCE, context)
  return self
}

function dispatch(name, extra = {}) {
  const waits = []
  const event = { waitUntil: (promise) => waits.push(promise), ...extra }
  listeners[name]?.(event)
  return { event, settled: () => Promise.all(waits) }
}

function request(path, { method = "GET", mode = "cors", accept = "text/html", headers = {} } = {}) {
  return { url: ORIGIN + path, method, mode, headers: new Headers({ Accept: accept, ...headers }) }
}

async function visit(path, options) {
  let answer
  const { settled } = dispatch("fetch", { request: request(path, options), respondWith: (promise) => { answer = promise } })
  const response = answer ? await answer : undefined
  await settled()
  return { response, handled: Boolean(answer) }
}

const page = (key = KEY, title = "Leçon") => `<!DOCTYPE html><html><head><meta name="lnclass-offline-key" content="${key}"><title>${title}</title></head><body>${title}</body></html>`

function serve(path, body, { keep = "keep", status = 200, cacheControl = "max-age=0, private, must-revalidate", redirected = false } = {}) {
  network = async (req) => {
    if (req.url !== ORIGIN + path) throw new TypeError("unexpected")
    const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": cacheControl }
    if (keep) headers["Lnclass-Offline"] = keep
    const response = new Response(body, { status, headers })
    if (redirected) Object.defineProperty(response, "redirected", { value: true })
    return response
  }
}

const offlineNetwork = () => { network = async () => { throw new TypeError("Failed to fetch") } }
const sendKey = async (key) => { const { settled } = dispatch("message", { data: { type: "lnclass:key", key } }); await settled() }
const pagesOf = (key) => [ ...(caches.stores.get(`lnclass-pages-${key}`)?.keys() ?? []) ]

beforeEach(async () => {
  caches = createCaches()
  const cache = await caches.open("lnclass-offline-v3")
  await cache.put(ORIGIN + "/offline.html", new Response("<html>Pas de connexion</html>", { headers: { "Content-Type": "text/html" } }))
  boot()
})

test("une page gardable est gardée sous la clé reçue, puis servie hors ligne avec la meta et l'heure", async () => {
  await sendKey(KEY)
  serve("/courses/svt", page())
  const online = await visit("/courses/svt", { mode: "navigate" })

  assert.equal(online.response.status, 200)
  assert.deepEqual(pagesOf(KEY), [ ORIGIN + "/courses/svt" ])

  offlineNetwork()
  const offline = await visit("/courses/svt", { mode: "navigate" })
  const html = await offline.response.text()

  assert.match(html, /<meta name="lnclass-offline-served" content="\d{4}-\d{2}-\d{2}T[^"]+Z">/)
  assert.match(html, /<title>Leçon<\/title>/)
})

test("une visite Turbo (fetch, Accept text/html) est gardée et servie comme une navigation", async () => {
  await sendKey(KEY)
  serve("/exercises/e1", page(KEY, "Sujet"))
  await visit("/exercises/e1", { mode: "cors", accept: "text/html, application/xhtml+xml" })
  offlineNetwork()

  const { response, handled } = await visit("/exercises/e1", { mode: "cors", accept: "text/html, application/xhtml+xml" })

  assert.ok(handled)
  assert.match(await response.text(), /lnclass-offline-served/)
})

test("réseau d'abord : en ligne, la réponse du réseau est rendue telle quelle, sans meta servie", async () => {
  await sendKey(KEY)
  serve("/courses/svt", page())
  await visit("/courses/svt")
  serve("/courses/svt", page(KEY, "Nouvelle version"))

  const { response } = await visit("/courses/svt")
  const html = await response.text()

  assert.match(html, /Nouvelle version/)
  assert.doesNotMatch(html, /lnclass-offline-served/)
})

for (const [label, options] of [
  [ "sans en-tête keep", { keep: null } ],
  [ "avec no-store", { cacheControl: "no-store" } ],
  [ "redirigée", { redirected: true } ],
  [ "en 500", { status: 500 } ],
  [ "en 302", { status: 302 } ],
  [ "avec un autre mot que keep", { keep: "all" } ],
]) {
  test(`une réponse ${label} n'est jamais gardée`, async () => {
    await sendKey(KEY)
    serve("/courses/svt", page(), options)
    await visit("/courses/svt")

    assert.deepEqual(pagesOf(KEY), [])
    offlineNetwork()
    assert.match(await (await visit("/courses/svt", { mode: "navigate" })).response.text(), /Pas de connexion/)
  })
}

test("une page dont la meta porte une autre clé que la clé reçue n'est pas gardée", async () => {
  await sendKey(KEY)
  serve("/courses/svt", page(OTHER))
  await visit("/courses/svt")

  assert.deepEqual(pagesOf(KEY), [])
  assert.deepEqual(pagesOf(OTHER), [])
})

test("sans clé reçue, ou avec une clé illisible, rien n'est gardé", async () => {
  serve("/courses/svt", page())
  await visit("/courses/svt")
  await sendKey("pas-une-cle")
  await visit("/courses/svt")

  assert.equal([ ...caches.stores.keys() ].filter((name) => name.startsWith("lnclass-pages-")).length, 0)
})

test("une page gardée sous une autre clé n'est jamais servie", async () => {
  await sendKey(KEY)
  serve("/courses/svt", page())
  await visit("/courses/svt")
  await sendKey(OTHER)
  offlineNetwork()

  assert.match(await (await visit("/courses/svt", { mode: "navigate" })).response.text(), /Pas de connexion/)
})

test("une page de 31 jours n'est pas servie et est retirée ; à 29 jours elle l'est", async () => {
  await sendKey(KEY)
  const old = await caches.open(`lnclass-pages-${KEY}`)
  const kept = (days) => new Response(page(), { headers: { "Content-Type": "text/html", "X-Lnclass-Saved-At": new Date(Date.now() - days * DAY).toISOString() } })
  await old.put(ORIGIN + "/old", kept(31))
  await old.put(ORIGIN + "/recent", kept(29))
  offlineNetwork()

  assert.match(await (await visit("/old", { mode: "navigate" })).response.text(), /Pas de connexion/)
  assert.deepEqual(pagesOf(KEY), [ ORIGIN + "/recent" ])
  assert.match(await (await visit("/recent", { mode: "navigate" })).response.text(), /lnclass-offline-served/)
})

test("à la 61e page gardée, la plus ancienne sort", async () => {
  await sendKey(KEY)
  for (let index = 1; index <= 61; index += 1) {
    serve(`/courses/c${index}`, page())
    await visit(`/courses/c${index}`)
  }

  const kept = pagesOf(KEY)
  assert.equal(kept.length, 60)
  assert.ok(!kept.includes(ORIGIN + "/courses/c1"))
  assert.ok(kept.includes(ORIGIN + "/courses/c61"))
})

test("la clé survit au redémarrage du programme", async () => {
  await sendKey(KEY)
  serve("/courses/svt", page())
  await visit("/courses/svt")
  boot(caches)
  offlineNetwork()

  assert.match(await (await visit("/courses/svt", { mode: "navigate" })).response.text(), /lnclass-offline-served/)
})

test("jamais gardé ni intercepté : POST, autre origine, image, frame Turbo", async () => {
  await sendKey(KEY)
  serve("/courses/svt", page())

  assert.equal((await visit("/courses/svt", { method: "POST" })).handled, false)
  assert.equal((await visit("/courses/svt", { accept: "image/png" })).handled, false)
  assert.equal((await visit("/courses/svt", { headers: { "Turbo-Frame": "courses" } })).handled, false)
  let foreign = false
  dispatch("fetch", { request: { url: "https://autre.test/x", method: "GET", mode: "navigate", headers: new Headers({ Accept: "text/html" }) }, respondWith: () => { foreign = true } })
  assert.equal(foreign, false)
  assert.deepEqual(pagesOf(KEY), [])
})

test("navigator.storage.persist() est demandé une seule fois, à la première page gardée", async () => {
  await sendKey(KEY)
  assert.equal(persistCalls, 0)
  serve("/a", page())
  await visit("/a")
  serve("/b", page())
  await visit("/b")

  assert.equal(persistCalls, 1)
})

test("les assets digérés sont gardés à la première demande, cache d'abord ensuite", async () => {
  let calls = 0
  network = async () => { calls += 1; return new Response("body{}", { status: 200, headers: { "Content-Type": "text/css" } }) }
  const first = await visit("/assets/application-3f9a1c2b4d.css", { accept: "text/css" })
  const second = await visit("/assets/application-3f9a1c2b4d.css", { accept: "text/css" })

  assert.equal(await first.response.text(), "body{}")
  assert.equal(await second.response.text(), "body{}")
  assert.equal(calls, 1)
  assert.equal((await visit("/assets/sans-empreinte.css", { accept: "text/css" })).handled, false)
})

test("les chunks esbuild déjà digérés (`chunk-XXXXXXXX.digested.js`) sont gardés aussi : sans eux, tout le JavaScript tombe hors ligne", async () => {
  let calls = 0
  network = async () => { calls += 1; return new Response("export{}", { status: 200, headers: { "Content-Type": "text/javascript" } }) }
  await visit("/assets/chunk-SFIKYOA5.digested.js", { accept: "*/*" })
  const second = await visit("/assets/chunk-SFIKYOA5.digested.js", { accept: "*/*" })

  assert.equal(await second.response.text(), "export{}")
  assert.equal(calls, 1)
  assert.equal((await visit("/assets/chunk.digested.js", { accept: "*/*" })).handled, false)
})

test("l'activation purge les anciennes versions et garde les caches de pages", async () => {
  await caches.open("lnclass-offline-v1")
  await caches.open("lnclass-assets-v0")
  await caches.open(`lnclass-pages-${KEY}`)
  const { settled } = dispatch("activate")
  await settled()

  const names = await caches.keys()
  assert.ok(!names.includes("lnclass-offline-v1"))
  assert.ok(!names.includes("lnclass-assets-v0"))
  assert.ok(names.includes("lnclass-offline-v3"))
  assert.ok(names.includes(`lnclass-pages-${KEY}`))
})

test("l'installation range la page « Pas de connexion » et ses deux fichiers", async () => {
  const fresh = createCaches()
  boot(fresh)
  const { settled } = dispatch("install")
  await settled()

  assert.deepEqual([ ...fresh.stores.get("lnclass-offline-v3").keys() ].sort(), [ ORIGIN + "/icon-192.png", ORIGIN + "/offline.css", ORIGIN + "/offline.html" ])
})

const forget = async (key = KEY) => { const { settled } = dispatch("message", { data: { type: "lnclass:forget", key } }); await settled() }
const storedKey = async () => { const hit = await (await caches.open("lnclass-state-v1")).match("/__lnclass/key"); return hit ? hit.text() : null }

test("forget : le cache de pages disparaît, la clé rangée aussi, et hors réseau seule la page « Pas de connexion » est rendue", async () => {
  await sendKey(KEY)
  serve("/courses/svt", page())
  await visit("/courses/svt")
  await forget()
  offlineNetwork()

  assert.ok(!(await caches.keys()).includes(`lnclass-pages-${KEY}`))
  assert.equal(await storedKey(), null)
  assert.match(await (await visit("/courses/svt", { mode: "navigate" })).response.text(), /Pas de connexion/)
  boot(caches)
  assert.match(await (await visit("/courses/svt", { mode: "navigate" })).response.text(), /Pas de connexion/)
})

test("une réponse réseau « Lnclass-Offline: forget » purge comme forget, et la réponse est rendue telle quelle", async () => {
  await sendKey(KEY)
  serve("/courses/svt", page())
  await visit("/courses/svt")
  serve("/login", "<html>Connexion</html>", { keep: "forget" })
  const { response } = await visit("/login", { mode: "navigate" })
  offlineNetwork()

  assert.match(await response.text(), /Connexion/)
  assert.ok(!(await caches.keys()).includes(`lnclass-pages-${KEY}`))
  assert.equal(await storedKey(), null)
  assert.match(await (await visit("/courses/svt", { mode: "navigate" })).response.text(), /Pas de connexion/)
})

test("sans clé courante, une page déjà rangée n'est jamais servie", async () => {
  const stale = await caches.open(`lnclass-pages-${KEY}`)
  await stale.put(ORIGIN + "/courses/svt", new Response(page(), { headers: { "Content-Type": "text/html", "X-Lnclass-Saved-At": new Date().toISOString() } }))
  offlineNetwork()

  assert.match(await (await visit("/courses/svt", { mode: "navigate" })).response.text(), /Pas de connexion/)
})

test("course : un corps différé suivi d'un forget ne recrée pas le cache de pages", async () => {
  await sendKey(KEY)
  let release
  const gate = new Promise((resolve) => { release = resolve })
  network = async () => {
    const response = new Response(page(), { status: 200, headers: { "Content-Type": "text/html", "Lnclass-Offline": "keep", "Cache-Control": "private" } })
    const text = response.text.bind(response)
    response.clone = () => ({ status: 200, redirected: false, headers: response.headers, text: async () => { await gate; return text() } })
    return response
  }
  let answer
  const { settled } = dispatch("fetch", { request: request("/courses/svt", { mode: "navigate" }), respondWith: (promise) => { answer = promise } })
  await answer
  await forget()
  release()
  await settled()

  assert.ok(!(await caches.keys()).includes(`lnclass-pages-${KEY}`))
})

test("une clé reçue de nouveau après un forget est de nouveau gardée (reconnexion)", async () => {
  await sendKey(KEY)
  await forget()
  await sendKey(KEY)
  serve("/courses/svt", page())
  await visit("/courses/svt")

  assert.deepEqual(pagesOf(KEY), [ ORIGIN + "/courses/svt" ])
})

// Chantier demarrage-app : l'icône ouvre « /?source=app ». Le programme retient l'accueil où « / » a renvoyé, y va ensuite
// directement (redirection locale, sans réseau), et sert tout de suite l'accueil gardé, marqué « lnclass-launch-served ».
const launchRequest = (path) => request(path, { mode: "navigate" })
let calls

// Le réseau suit le renvoi de « / » vers `home` (une réponse marquée redirigée, d'URL finale `home`) ; il compte ses appels.
function serveLaunch(home, body, { keep = "keep" } = {}) {
  calls = []
  network = async (req) => {
    calls.push(new URL(req.url).pathname + new URL(req.url).search)
    const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "max-age=0, private, must-revalidate" }
    if (keep) headers["Lnclass-Offline"] = keep
    const response = new Response(body, { status: 200, headers })
    if (new URL(req.url).pathname === "/") {
      Object.defineProperty(response, "redirected", { value: true })
      Object.defineProperty(response, "url", { value: ORIGIN + home })
    }
    return response
  }
}

const homeOf = async (key) => (await (await caches.open("lnclass-state-v1")).match(`${ORIGIN}/__lnclass/home/${key}`))?.text()

test("premier lancement : « / » part au serveur, et l'accueil où il renvoie est retenu sous la clé", async () => {
  await sendKey(KEY)
  serveLaunch("/student", page(KEY, "Accueil"))

  const { response } = await visit("/?source=app", { mode: "navigate" })

  assert.match(await response.text(), /Accueil/)
  assert.deepEqual(calls, [ "/?source=app" ])
  assert.equal(await homeOf(KEY), "/student")
})

test("lancement suivant : redirection locale vers l'accueil retenu, sans aucun appel au réseau", async () => {
  await sendKey(KEY)
  serveLaunch("/student", page(KEY, "Accueil"))
  await visit("/?source=app", { mode: "navigate" })
  calls = []

  const { response } = await visit("/?source=app", { mode: "navigate" })

  assert.equal(response.status, 302)
  assert.equal(response.headers.get("Location"), ORIGIN + "/student?source=app")
  assert.deepEqual(calls, [])
})

test("l'accueil gardé est servi tout de suite au lancement, marqué « lnclass-launch-served », sans réseau", async () => {
  await sendKey(KEY)
  serveLaunch("/student", page(KEY, "Accueil gardé"))
  await visit("/student", { mode: "navigate" })
  calls = []

  const { response } = await visit("/student?source=app", { mode: "navigate" })
  const html = await response.text()

  assert.deepEqual(calls, [])
  assert.match(html, /<meta name="lnclass-launch-served" content="\d{4}-[^"]+">/)
  assert.doesNotMatch(html, /lnclass-offline-served/)
  assert.match(html, /Accueil gardé/)
})

test("la page rechargée avec « source=app » est gardée sous l'adresse sans le paramètre", async () => {
  await sendKey(KEY)
  serveLaunch("/student", page(KEY, "Accueil frais"))

  await visit("/student?source=app", { mode: "cors", accept: "text/html, application/xhtml+xml" })

  assert.deepEqual(pagesOf(KEY), [ ORIGIN + "/student" ])
})

test("accueil retenu sans page gardée (enseignant) : un seul appel, à l'accueil, jamais à « / »", async () => {
  await sendKey(KEY)
  serveLaunch("/teacher", page(KEY, "Accueil enseignant"), { keep: null })
  await visit("/?source=app", { mode: "navigate" })
  calls = []

  await visit("/?source=app", { mode: "navigate" })
  const { response } = await visit("/teacher?source=app", { mode: "navigate" })

  assert.deepEqual(calls, [ "/teacher?source=app" ])
  assert.match(await response.text(), /Accueil enseignant/)
})

test("sans clé (visiteur), rien n'est retenu ni servi du cache : « / » part au serveur à chaque lancement", async () => {
  serveLaunch("/student", page(KEY, "Accueil"))
  await visit("/?source=app", { mode: "navigate" })
  await visit("/?source=app", { mode: "navigate" })

  assert.deepEqual(calls, [ "/?source=app", "/?source=app" ])
  assert.equal(await homeOf(KEY), undefined)
})

test("la clé oubliée (déconnexion) efface l'accueil retenu : le lancement suivant repart au serveur", async () => {
  await sendKey(KEY)
  serveLaunch("/student", page(KEY, "Accueil"))
  await visit("/?source=app", { mode: "navigate" })
  const { settled } = dispatch("message", { data: { type: "lnclass:forget", key: KEY } })
  await settled()
  calls = []

  await visit("/?source=app", { mode: "navigate" })

  assert.equal(await homeOf(KEY), undefined)
  assert.deepEqual(calls, [ "/?source=app" ])
})

test("un accueil retenu que le serveur renvoie ailleurs est remplacé par la nouvelle adresse", async () => {
  await sendKey(KEY)
  serveLaunch("/pending", page(KEY, "En attente"), { keep: null })
  await visit("/?source=app", { mode: "navigate" })
  network = async (req) => {
    const response = new Response(page(KEY, "Accueil enseignant"), { status: 200, headers: { "Content-Type": "text/html" } })
    Object.defineProperty(response, "redirected", { value: true })
    Object.defineProperty(response, "url", { value: ORIGIN + "/teacher" })
    return response
  }

  await visit("/pending?source=app", { mode: "navigate" })

  assert.equal(await homeOf(KEY), "/teacher")
})

test("hors ligne, accueil gardé : servi au lancement comme d'habitude, sans écran « Pas de connexion »", async () => {
  await sendKey(KEY)
  serveLaunch("/student", page(KEY, "Accueil gardé"))
  await visit("/?source=app", { mode: "navigate" })
  await visit("/student", { mode: "navigate" })
  offlineNetwork()

  const redirect = await visit("/?source=app", { mode: "navigate" })
  const { response } = await visit("/student?source=app", { mode: "navigate" })

  assert.equal(redirect.response.status, 302)
  assert.match(await response.text(), /Accueil gardé/)
})
