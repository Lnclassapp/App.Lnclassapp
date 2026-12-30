import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { OfflineBanner } from "#web/components/offline-banner.tsx"
import { type Asked, FakeCaches, type Network, ORIGIN, request, Worker } from "./worker.ts"

const KEY = "0123456789abcdef"
const OTHER = "fedcba9876543210"
const DAY = 86_400_000
const PAGES = `lnclass-pages-${KEY}`
const NAVIGATE = { mode: "navigate" }
const DATA = { accept: "application/json" }

let caches: FakeCaches
let network: Network
let calls: string[]
let worker: Worker
/** L'accueil que le programme demande lui-même (« / ») quand une clé arrive sans accueil retenu ; en panne par défaut. */
let homeCopy: () => Promise<Response>

/** Un redémarrage du programme garde les caches. */
const boot = () => {
  worker = new Worker(caches, async (request) => {
    if (request.url === `${ORIGIN}/` && request.mode !== "navigate") return homeCopy()
    calls.push(request.url.slice(ORIGIN.length))
    return network(request)
  })
}
beforeEach(async () => {
  vi.restoreAllMocks()
  caches = new FakeCaches()
  calls = []
  homeCopy = async () => received(new Response("", { status: 503 }), { url: `${ORIGIN}/` })
  await (await caches.open("lnclass-offline-v4")).put("/offline.html", new Response("<html>Pas de connexion</html>"))
  boot()
})

const page = (title = "Leçon", key = KEY, head = "") =>
  `<!DOCTYPE html><html><head><meta name="lnclass-offline-key" content="${key}"/><title>${title}</title>${head}</head><body>${title}</body></html>`
type Served = { keep?: string | null; status?: number; cacheControl?: string; type?: string; key?: string }
const respond = (
  body: string,
  {
    keep = "keep",
    status = 200,
    cacheControl = "max-age=0, private, must-revalidate",
    type = "text/html; charset=utf-8",
    key,
  }: Served = {},
) => {
  const headers = new Headers({ "Content-Type": type, "Cache-Control": cacheControl })
  if (keep) headers.set("Lnclass-Offline", keep)
  if (key) headers.set("Lnclass-Offline-Key", key)
  return new Response(body, { status, headers })
}
const received = (response: Response, seen: { [name in "url" | "redirected" | "type" | "status"]?: unknown }) =>
  Object.defineProperties(response, Object.fromEntries(Object.entries(seen).map(([name, value]) => [name, { value }])))
/** Un appel de la page (fetch) suit les renvois : il reçoit la page d'arrivée. Une navigation ne les suit pas, voir `open`. */
const redirectedTo = (path: string, response: Response) => received(response, { url: ORIGIN + path, redirected: true })
const serve = (body: string, options?: Served) => {
  network = async () => respond(body, options)
}
const cut = () => {
  network = () => Promise.reject(new TypeError("Failed to fetch"))
}
const login = (key: unknown = KEY) => worker.message("lnclass:key", key)
const forget = () => worker.message("lnclass:forget", KEY)
const read = async (path: string, options: Parameters<Worker["fetch"]>[1] = NAVIGATE) => (await worker.fetch(path, options))?.text()
const stateOf = async (path: string) => (await (await caches.open("lnclass-state-v1")).match(path))?.text()
const homeOf = () => stateOf(`/__lnclass/home/${KEY}`)

describe("installation", () => {
  it("range la page « Pas de connexion » et ses trois fichiers", async () => {
    caches = new FakeCaches()
    boot()
    await worker.dispatch("install")
    expect(caches.paths("lnclass-offline-v4").sort()).toEqual(["/icon-192.png", "/offline.css", "/offline.html", "/offline.js"])
  })

  it("retire les anciennes versions et garde les pages du téléphone", async () => {
    for (const name of ["lnclass-shell-v1", "lnclass-assets-v0", PAGES]) await caches.open(name)
    await worker.dispatch("activate")
    expect(await caches.keys()).toEqual(["lnclass-offline-v4", PAGES])
  })

  it("à la place du programme de Rails : ses pages et leurs fichiers restent, et s'ouvrent sans réseau", async () => {
    const saved = { headers: { "Content-Type": "text/html", "X-Lnclass-Saved-At": new Date().toISOString() } }
    const kept = { "/students": "Accueil de Rails", "/courses/svt": "Leçon de Rails" }
    for (const [path, text] of Object.entries(kept))
      await (await caches.open(PAGES)).put(`${ORIGIN}${path}`, new Response(`<html><head></head>${text}</html>`, saved))
    await (await caches.open("lnclass-assets-v1")).put(`${ORIGIN}/assets/application-3f9a1c2b.js`, new Response("script de Rails"))
    await caches.open("lnclass-offline-v3")
    await worker.dispatch("activate")
    await login()
    expect((await caches.keys()).sort()).toEqual(["lnclass-assets-v1", "lnclass-offline-v4", PAGES, "lnclass-state-v1"].sort())
    cut()
    for (const [path, text] of Object.entries(kept)) expect(await read(path)).toContain(text)
    expect(await read("/assets/application-3f9a1c2b.js", { accept: "*/*" })).toBe("script de Rails")
  })
})

describe("page gardée", () => {
  it("rangée sous la clé reçue, puis servie hors ligne avec son heure", async () => {
    await login()
    serve(page())
    expect(await read("/courses/svt")).toBe(page())
    expect(caches.paths(PAGES)).toEqual(["/courses/svt"])
    cut()
    const html = await read("/courses/svt")
    expect(html).toMatch(/<head><meta name="lnclass-offline-served" content="\d{4}-\d{2}-\d{2}T[^"]+Z">/)
    expect(html).toContain("<title>Leçon</title>")
  })

  it("servie hors ligne, elle porte déjà son bandeau et sa date ", async () => {
    const saved = new Date(Date.now() - DAY)
    saved.setHours(9, 7)
    const date = `${saved.toLocaleDateString("fr", { day: "2-digit", month: "2-digit" })} à 09:07`
    const banner = (role: "student" | "teacher") => renderToString(createElement(OfflineBanner, { role }))
    await login()
    const pages = await caches.open(PAGES)
    const keep = (path: string, html: string) =>
      pages.put(path, new Response(page("Leçon", KEY, "") + html, { headers: { "X-Lnclass-Saved-At": saved.toISOString() } }))
    await keep("/student", banner("student"))
    await keep("/teacher", banner("teacher"))
    cut()
    const shown = async (path: string) => /<div id="offline_status"([^>]*)>.*<span>(.*)<\/span>/s.exec((await read(path)) ?? "")?.slice(1)
    const [attributes, text] = (await shown("/student")) ?? []
    expect(attributes).not.toContain("hidden")
    expect(text).toBe(`Hors ligne. Tu lis une page gardée sur ton téléphone. Gardée le ${date}`)
    expect((await shown("/teacher"))?.[1]).toContain(`Vous lisez une page gardée sur votre téléphone. Gardée le ${date}`)
  })

  it("une page demandée d'avance (fetch, text/html) se garde comme une visite", async () => {
    await login()
    serve(page("Copie"))
    await worker.fetch("/exercises/e1/offline_copy")
    cut()
    expect(await read("/exercises/e1/offline_copy")).toContain("lnclass-offline-served")
  })

  it("elle vient avec ses fichiers, demandés une seule fois : sinon elle s'afficherait sans répondre", async () => {
    await login()
    const files = ["/assets/new-D4xYz_-1.js", "/assets/exam_sheet-AbC.css", "/icons/mini.svg?v=1a2b"]
    const head = `<link rel="modulepreload" href="${files[0]}"/><script src="${files[0]}"></script><link rel="stylesheet" href="${files[1]}"/>`
    const icons = '<svg><use href="/icons/mini.svg?v=1a2b#check"/></svg><svg><use href="/icons/mini.svg?v=1a2b#flag"/></svg>'
    network = async ({ url }) => (/assets|icons/.test(url) ? new Response("contenu") : respond(page("Copie", KEY, head + icons)))
    await worker.fetch("/exercises/e1/offline_copy")
    await worker.fetch("/exercises/e1/offline_copy")
    expect(caches.paths("lnclass-assets-v2")).toEqual(files)
    expect(calls.filter((path) => /^.(?:assets|icons)/.test(path))).toEqual(files)
  })

  it("réseau d'abord : en ligne, la réponse du serveur est rendue telle quelle", async () => {
    await login()
    serve(page())
    await read("/courses/svt")
    serve(page("Nouvelle version"))
    expect(await read("/courses/svt")).toBe(page("Nouvelle version"))
  })

  it.each<[string, () => Response]>([
    ["sans en-tête keep", () => respond(page(), { keep: null })],
    ["avec no-store", () => respond(page(), { cacheControl: "no-store" })],
    ["redirigée", () => redirectedTo("/x", respond(page()))],
    ["en 500", () => respond(page(), { status: 500 })],
    ["avec un autre mot que keep", () => respond(page(), { keep: "all" })],
    ["d'une autre clé", () => respond(page("Leçon", OTHER))],
  ])("jamais une réponse %s", async (_, response) => {
    await login()
    network = async () => response()
    await read("/courses/svt")
    expect([caches.paths(PAGES), caches.paths(`lnclass-pages-${OTHER}`)]).toEqual([[], []])
    cut()
    expect(await read("/courses/svt")).toContain("Pas de connexion")
  })

  it("rien sans clé, ni avec une clé illisible", async () => {
    serve(page())
    await read("/courses/svt")
    for (const key of ["pas-une-cle", null, 12]) await login(key)
    await read("/courses/svt")
    expect((await caches.keys()).filter((name) => name.startsWith("lnclass-pages-"))).toEqual([])
  })

  it("jamais servie à une autre clé ; la clé survit au redémarrage du programme", async () => {
    await login()
    serve(page())
    await read("/courses/svt")
    cut()
    boot()
    expect(await read("/courses/svt")).toContain("lnclass-offline-served")
    await login(OTHER)
    expect(await read("/courses/svt")).toContain("Pas de connexion")
  })

  it("plus de 30 jours : elle n'est ni servie ni gardée", async () => {
    await login()
    const pages = await caches.open(PAGES)
    const kept = (days: number) =>
      new Response(page(), { headers: { "X-Lnclass-Saved-At": new Date(Date.now() - days * DAY).toISOString() } })
    await pages.put("/old", kept(31))
    await pages.put("/recent", kept(29))
    cut()
    expect(await read("/old")).toContain("Pas de connexion")
    expect(caches.paths(PAGES)).toEqual(["/recent"])
    expect(await read("/recent")).toContain("lnclass-offline-served")
  })

  it("à la 61e, la plus ancienne sort", async () => {
    await login()
    serve(page())
    for (let index = 1; index <= 61; index += 1) await read(`/courses/c${index}`)
    const kept = caches.paths(PAGES)
    expect([kept.length, kept[0], kept.at(-1)]).toEqual([60, "/courses/c2", "/courses/c61"])
  })

  it("ni un envoi, ni une image, ni un autre site ne sont interceptés", async () => {
    await login()
    serve(page())
    expect(await worker.fetch("/courses/svt", { method: "POST" })).toBeUndefined()
    expect(await worker.fetch("/courses/svt", { accept: "image/png" })).toBeUndefined()
    const foreign: Asked = { url: "https://autre.test/x", method: "GET", mode: "navigate", headers: new Headers({ Accept: "text/html" }) }
    expect(await worker.dispatch("fetch", { request: foreign })).toBeUndefined()
    expect(caches.paths(PAGES)).toEqual([])
  })

  it("la place durable n'est demandée qu'une fois, à la première page", async () => {
    await login()
    expect(worker.persistCalls).toBe(0)
    serve(page())
    await read("/a")
    await read("/b")
    expect(worker.persistCalls).toBe(1)
  })
})

describe("données d'un écran visité dans l'application", () => {
  const data = (body: object, options: Served = {}) => {
    network = async () => respond(JSON.stringify(body), { type: "application/json", key: KEY, ...options })
  }

  it("gardées sous la clé que le serveur donne, puis servies avec leur heure", async () => {
    await login()
    data({ title: "SVT" })
    await worker.fetch("/api/courses/svt", DATA)
    cut()
    const kept = await worker.fetch("/api/courses/svt", DATA)
    expect(await kept?.json()).toEqual({ title: "SVT" })
    expect(kept?.headers.get("X-Lnclass-Saved-At")).toMatch(/Z$/)
    expect((await worker.fetch("/api/courses/autre", DATA))?.type).toBe("error")
  })

  it("jamais pour une autre clé, ni une redirection", async () => {
    await login()
    data({ title: "SVT" }, { key: OTHER })
    await worker.fetch("/api/courses/svt", DATA)
    data({ redirect: "/login" })
    await worker.fetch("/api/courses/svt", DATA)
    expect(caches.paths(PAGES)).toEqual([])
  })

  it("l'écran rechargé hors ligne s'ouvre depuis une page gardée, qui y mène", async () => {
    await login()
    serve(page("Accueil"))
    await read("/students")
    data({ title: "SVT" })
    await worker.fetch("/api/courses/svt?tab=1", DATA)
    cut()
    const redirect = await worker.fetch("/courses/svt?tab=1", NAVIGATE)
    expect([redirect?.status, redirect?.headers.get("Location")]).toEqual([
      302,
      `${ORIGIN}/students?lnclass_next=%2Fcourses%2Fsvt%3Ftab%3D1`,
    ])
    expect(await read("/students?lnclass_next=%2Fcourses%2Fsvt%3Ftab%3D1")).toContain("Accueil")
    expect(await read("/courses/autre")).toContain("Pas de connexion")
  })

  it("une page gardée par Rails n'y mène pas : celle de Node, même plus ancienne, ou « Pas de connexion »", async () => {
    const fromRails = async (path: string) =>
      (await caches.open(PAGES)).put(
        ORIGIN + path,
        new Response(page("Rails"), { headers: { "Content-Type": "text/html", "X-Lnclass-Saved-At": new Date().toISOString() } }),
      )
    await login()
    data({ title: "SVT" })
    await worker.fetch("/api/courses/svt", DATA)
    await fromRails("/classes")
    cut()
    expect(await read("/courses/svt")).toContain("Pas de connexion")
    serve(page("Accueil"))
    await read("/students")
    await fromRails("/devoirs")
    cut()
    const redirect = await worker.fetch("/courses/svt", NAVIGATE)
    expect(redirect?.headers.get("Location")).toBe(`${ORIGIN}/students?lnclass_next=%2Fcourses%2Fsvt`)
    expect(await read("/devoirs")).toContain("Rails")
  })

  it("elles ont leurs propres 60 places", async () => {
    await login()
    serve(page())
    await read("/students")
    data({})
    for (let index = 1; index <= 61; index += 1) await worker.fetch(`/api/courses/c${index}`, DATA)
    const kept = caches.paths(PAGES)
    expect([kept.length, kept[0], kept[1]]).toEqual([61, "/students", "/api/courses/c2"])
  })

  it("une session perdue (401) fait oublier la clé", async () => {
    await login()
    serve(page())
    await read("/courses/svt")
    data({ error: "unauthenticated" }, { status: 401, keep: null })
    await worker.fetch("/api/courses/svt", DATA)
    expect([caches.paths(PAGES), await stateOf("/__lnclass/key")]).toEqual([[], undefined])
  })
})

describe("fichiers à empreinte", () => {
  it.each(["/assets/app-3f9a1c2b.css", "/icons/mini.svg?v=1a2b", "/images/lnclass/x.webp?v=1a2b"])(
    "%s : gardé à la première demande",
    async (path) => {
      network = async () => new Response("contenu")
      for (let turn = 0; turn < 2; turn += 1) expect(await read(path, { accept: "*/*" })).toBe("contenu")
      expect(calls).toEqual([path])
    },
  )

  it("une image sans empreinte passe par le navigateur ; la page hors ligne garde son style", async () => {
    expect(await worker.fetch("/images/x.png", { accept: "image/*" })).toBeUndefined()
    await (await caches.open("lnclass-offline-v4")).put("/offline.css", new Response("body{}"))
    cut()
    expect(await read("/offline.css", { accept: "text/css" })).toBe("body{}")
  })
})

describe("oubli de la clé", () => {
  it.each<[string, () => Promise<unknown>]>([
    ["message de la page à la déconnexion", () => forget()],
    [
      "réponse « forget » d'un visiteur, rendue telle quelle",
      async () => {
        serve("<html>Connexion</html>", { keep: "forget" })
        expect(await read("/login")).toBe("<html>Connexion</html>")
      },
    ],
  ])("%s : pages et clé disparaissent", async (_, act) => {
    await login()
    serve(page())
    await read("/courses/svt")
    await act()
    cut()
    expect(await caches.keys()).not.toContain(PAGES)
    expect(await stateOf("/__lnclass/key")).toBeUndefined()
    expect(await read("/courses/svt")).toContain("Pas de connexion")
    boot()
    expect(await read("/courses/svt")).toContain("Pas de connexion")
  })

  it("sans clé courante, une page déjà rangée n'est jamais servie", async () => {
    const saved = { "X-Lnclass-Saved-At": new Date().toISOString() }
    await (await caches.open(PAGES)).put("/courses/svt", new Response(page(), { headers: saved }))
    cut()
    expect(await read("/courses/svt")).toContain("Pas de connexion")
  })

  it("un corps lu après l'oubli ne recrée pas le cache ; une clé redonnée garde de nouveau", async () => {
    await login()
    const gate = Promise.withResolvers<void>()
    network = async () => {
      const response = respond(page())
      const late = { status: 200, redirected: false, headers: response.headers, text: () => gate.promise.then(() => page()) }
      return Object.assign(response, { clone: () => late })
    }
    const visit = worker.fetch("/courses/svt", NAVIGATE)
    await forget()
    gate.resolve()
    await visit
    expect(await caches.keys()).not.toContain(PAGES)

    await login()
    serve(page())
    await read("/courses/svt")
    expect(caches.paths(PAGES)).toEqual(["/courses/svt"])
  })
})

describe("lancement de l'application (« /?source=app »)", () => {
  const LAUNCH = "/?source=app"
  type Site = Record<string, { to: string } | { title: string; options?: Served }>
  let site: Site
  let offline: boolean
  let windows: number

  /** Une navigation renvoyée ailleurs donne au programme une réponse illisible : ni adresse, ni statut, ni « redirected ». */
  const answer = ({ url, mode }: Asked, path: string): Response => {
    const found = site[path]
    if (!found) return received(respond("absente", { status: 404, keep: null }), { url: ORIGIN + path })
    if (!("to" in found)) return received(respond(page(found.title), found.options), { url: mode === "navigate" ? url : ORIGIN + path })
    if (mode === "navigate") return received(Response.error(), { type: "opaqueredirect", url })
    return redirectedTo(found.to, answer({ url, mode } as Asked, found.to))
  }
  beforeEach(() => {
    site = {}
    offline = false
    windows = 0
    network = async (asked) => {
      if (offline) throw new TypeError("Failed to fetch")
      return answer(asked, new URL(asked.url).pathname)
    }
  })

  /** Ouvre une adresse comme le navigateur : il suit lui-même chaque renvoi, et chaque pas repasse par le programme avec le même identifiant. */
  const open = async (path: string, { client = `fenetre-${++windows}` } = {}): Promise<{ path: string; html: string }> => {
    const response = await worker.dispatch("fetch", { request: request(path, NAVIGATE), resultingClientId: client })
    if (!response) throw new Error(`${path} : pas intercepté`)
    const found = site[new URL(path, ORIGIN).pathname]
    if (response.type === "opaqueredirect" && found && "to" in found) return open(found.to, { client })
    const moved = response.headers.get("Location")
    return moved ? open(moved.slice(ORIGIN.length), { client }) : { path, html: await response.text() }
  }
  /** Le serveur renvoie « / » vers l'accueil du compte. */
  const homeIs = (home: string, title = "Accueil", options: Served = {}) => {
    site = { "/": { to: home }, [home]: { title, options } }
  }

  it("le premier part au serveur, qui dit l'accueil ; le suivant y va sans réseau", async () => {
    await login()
    homeIs("/students")
    expect((await open(LAUNCH)).path).toBe("/students")
    expect([calls, await homeOf()]).toEqual([[LAUNCH, "/students"], "/students"])
    expect((await open(LAUNCH)).path).toBe("/students?source=app")
    expect(calls).toHaveLength(2)
  })

  it("ouverte en ligne, fermée, rouverte sans réseau : l'accueil gardé, pas « Pas de connexion »", async () => {
    await login()
    homeIs("/students", "Accueil gardé")
    await open(LAUNCH)
    boot()
    offline = true
    const { path, html } = await open(LAUNCH)
    expect(path).toBe("/students?source=app")
    expect(html).toContain("Accueil gardé")
    expect(html).toMatch(/<meta name="lnclass-launch-served" content="\d{4}-[^"]+">/)
    expect(html).not.toContain("lnclass-offline-served")
  })

  it("connecté puis fermée, sans jamais l'avoir relancée en ligne : l'accueil s'ouvre déjà sans réseau", async () => {
    homeCopy = async () => redirectedTo("/students", respond(page("Accueil gardé")))
    await login()
    expect([await homeOf(), caches.paths(PAGES)]).toEqual(["/students", ["/students"]])
    boot()
    offline = true
    expect((await open(LAUNCH)).html).toContain("Accueil gardé")
    homeCopy = async () => redirectedTo("/teachers", respond(page("Redemandé")))
    await login()
    expect(await homeOf()).toBe("/students")
  })

  it.each<[string, string, () => Promise<unknown>]>([
    ["la page d'un autre compte n'est pas gardée", OTHER, async () => {}],
    ["une déconnexion pendant la demande ne laisse rien", KEY, () => forget()],
  ])("accueil demandé à la connexion : %s", async (_, key, meanwhile) => {
    homeCopy = async () => {
      await meanwhile()
      return redirectedTo("/students", respond(page("Accueil", key)))
    }
    await login()
    expect([caches.paths(PAGES), caches.paths(`lnclass-pages-${OTHER}`)]).toEqual([[], []])
    offline = true
    expect((await open(LAUNCH)).html).toContain("Pas de connexion")
  })

  it("accueil demandé à la connexion : reçu après un changement de compte, il ne devient pas celui du nouveau", async () => {
    const asked = Promise.withResolvers<void>()
    const late = Promise.withResolvers<Response>()
    homeCopy = () => {
      asked.resolve()
      return late.promise
    }
    const first = login()
    await asked.promise
    homeCopy = async () => received(new Response("", { status: 503 }), { url: `${ORIGIN}/` })
    await login(OTHER)
    late.resolve(redirectedTo("/students", respond(page("Accueil du premier"))))
    await first
    expect([await homeOf(), await stateOf(`/__lnclass/home/${OTHER}`)]).toEqual([undefined, undefined])
  })

  it("un navigateur qui ne dit pas la page à venir : le renvoi passe quand même", async () => {
    await login()
    homeIs("/students")
    expect((await open(LAUNCH, { client: "" })).path).toBe("/students")
  })

  it("après plusieurs renvois, c'est l'arrivée qui est retenue", async () => {
    await login()
    site = { "/": { to: "/students" }, "/students": { to: "/account/pending" }, "/account/pending": { title: "En attente" } }
    await open(LAUNCH)
    expect(await homeOf()).toBe("/account/pending")
  })

  it("seul un lancement retient un accueil, et jamais une page rendue faute de réseau", async () => {
    await login()
    site = { "/courses/svt": { title: "SVT" }, "/": { to: "/students" } }
    await open("/courses/svt")
    await open("/")
    offline = true
    await open(LAUNCH)
    expect(await homeOf()).toBeUndefined()
  })

  it("relu par la page avec « source=app », il est gardé sous l'adresse sans le paramètre", async () => {
    await login()
    homeIs("/students", "Accueil frais")
    await worker.fetch("/students?source=app")
    expect(caches.paths(PAGES)).toEqual(["/students"])
  })

  it("les données de l'écran, demandées à la même adresse sous /api, ne sont pas un accueil", async () => {
    await login()
    homeIs("/students")
    await open(LAUNCH)
    site["/api/students"] = { title: "{}" }
    await worker.fetch("/api/students?source=app", DATA)
    expect(await homeOf()).toBe("/students")
  })

  it("accueil retenu mais non gardé : un seul appel, jamais à « / »", async () => {
    await login()
    homeIs("/teams", "Accueil équipe", { keep: null })
    await open(LAUNCH)
    calls = []
    expect((await open(LAUNCH)).html).toContain("Accueil équipe")
    expect(calls).toEqual(["/teams?source=app"])
  })

  it("un visiteur repart au serveur à chaque fois ; la déconnexion oublie l'accueil", async () => {
    homeIs("/students")
    await open(LAUNCH)
    expect(await homeOf()).toBeUndefined()
    await login()
    await open(LAUNCH)
    expect(await homeOf()).toBe("/students")
    await forget()
    expect(await homeOf()).toBeUndefined()
    offline = true
    expect((await open(LAUNCH)).html).toContain("Pas de connexion")
  })

  it("session finie : le lancement mène à la connexion, qui fait tout oublier et n'est pas retenue", async () => {
    await login()
    homeIs("/teams", "Accueil équipe", { keep: null })
    await open(LAUNCH)
    site = { "/teams": { to: "/login" }, "/login": { title: "Connexion", options: { keep: "forget" } } }
    expect((await open(LAUNCH)).html).toContain("Connexion")
    expect([await homeOf(), await stateOf("/__lnclass/key")]).toEqual([undefined, undefined])
  })

  it("un autre compte n'ouvre jamais l'accueil du précédent", async () => {
    await login()
    homeIs("/students", "Accueil du premier")
    await open(LAUNCH)
    await login(OTHER)
    offline = true
    expect((await open(LAUNCH)).html).toContain("Pas de connexion")
  })

  it("un accueil que le serveur renvoie ailleurs est remplacé, qu'il soit gardé ou non", async () => {
    await login()
    homeIs("/account/pending", "En attente", { keep: null })
    await open(LAUNCH)
    site = {
      "/account/pending": { to: "/students" },
      "/students": { title: "Accueil élève" },
      "/teachers": { title: "Accueil enseignant" },
    }
    await open(LAUNCH)
    expect(await homeOf()).toBe("/students")
    // Gardé, il s'ouvre sans le serveur ; c'est la relecture faite par la page qui suit le renvoi.
    site["/students"] = { to: "/teachers" }
    await worker.fetch("/students?source=app")
    expect(await homeOf()).toBe("/teachers")
  })

  it("un accueil refusé est oublié ; une panne le laisse", async () => {
    await login()
    homeIs("/teams", "Accueil équipe", { keep: null })
    await open(LAUNCH)
    site["/teams"] = { title: "Panne", options: { status: 500, keep: null } }
    await open(LAUNCH)
    expect(await homeOf()).toBe("/teams")
    site["/teams"] = { title: "Refus", options: { status: 403, keep: null } }
    await open(LAUNCH)
    expect(await homeOf()).toBeUndefined()
  })
})
