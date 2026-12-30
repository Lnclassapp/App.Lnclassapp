import { beforeEach, describe, expect, it, vi } from "vitest"
import { FakeCaches, ORIGIN, SOURCE, Worker } from "./worker.ts"

let worker: Worker
let sent: { url: string; init: RequestInit | undefined }[]
let isCut: boolean
beforeEach(() => {
  vi.restoreAllMocks()
  sent = []
  isCut = false
  worker = new Worker(new FakeCaches(), async ({ url }, init) => {
    sent.push({ url, init })
    if (isCut) throw new TypeError("réseau coupé")
    return new Response(null, { status: 204 })
  })
})
const push = (payload: unknown) => worker.dispatch("push", { data: { json: () => payload } })
const click = async (url?: string) => {
  const close = vi.fn()
  await worker.dispatch("notificationclick", { notification: { close, data: url === undefined ? undefined : { url } } })
  return close
}

it("le programme : six écouteurs, sans dépendance, sans synchronisation d'arrière-plan", () => {
  expect(Object.keys(worker.listeners).sort()).toEqual(["activate", "fetch", "install", "message", "notificationclick", "push"])
  expect(SOURCE).not.toMatch(/\bimport\b|importScripts/)
  // Le numéro augmente avec offline.html ; le nom des pages est aussi celui que la page purge (store.ts).
  for (const line of ['const CACHE = "lnclass-offline-v4"', 'const PAGES_PREFIX = "lnclass-pages-"']) expect(SOURCE).toContain(line)
})

describe("push", () => {
  it("affiche titre, texte, icône et étiquette, avec une adresse de l'application", async () => {
    await push({ title: "Lnclass", body: "Ta classe avance", url: "/", tag: "inactive" })
    expect(worker.shown).toEqual([
      { title: "Lnclass", options: { body: "Ta classe avance", icon: "/icon-192.png", tag: "inactive", data: { url: `${ORIGIN}/` } } },
    ])
  })

  it("sans charge, illisible, sans titre ou sans texte : rien", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    await worker.dispatch("push", { data: null })
    const json = () => {
      throw new SyntaxError("x")
    }
    await worker.dispatch("push", { data: { json } })
    await push({ title: "Lnclass" })
    await push({ body: "x" })
    expect(worker.shown).toEqual([])
  })

  it("une adresse d'un autre site, invalide ou absente mène à l'accueil", async () => {
    for (const url of ["https://evil.test/x", "http://[bad", undefined]) await push({ title: "L", body: "b", url })
    expect(worker.shown.map(({ options }) => options)).toEqual(Array(3).fill(expect.objectContaining({ data: { url: `${ORIGIN}/` } })))
  })
})

describe("notificationclick", () => {
  it("ferme la notification et ouvre l'adresse", async () => {
    expect(await click(`${ORIGIN}/courses`)).toHaveBeenCalledOnce()
    expect([worker.opened, sent]).toEqual([[`${ORIGIN}/courses`], []])
  })

  it("reprend l'onglet déjà ouvert à cette adresse", async () => {
    worker.windows = [`${ORIGIN}/autre`, `${ORIGIN}/courses`]
    await click(`${ORIGIN}/courses`)
    expect([worker.focused, worker.opened]).toEqual([[`${ORIGIN}/courses`], []])
  })

  it.each(["https://evil.test/x?push=a", "javascript:alert(1)", "http://[bad", undefined])(
    "%s : fermée, jamais ouverte ni signalée",
    async (url) => {
      expect(await click(url)).toHaveBeenCalledOnce()
      expect([worker.opened, worker.focused, sent]).toEqual([[], [], []])
    },
  )

  it("push= : signale l'ouverture avec la clé d'envoi, rien d'autre ; un échec n'empêche pas d'ouvrir", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    const url = `${ORIGIN}/eleve/classe?push=result%3Aabc#devoir-x`
    await click(url)
    expect(sent).toHaveLength(1)
    const [{ url: address, init } = { url: "", init: undefined }] = sent
    expect([address, init?.method, init?.credentials]).toEqual([`${ORIGIN}/api/analytics/browser-events`, "POST", "same-origin"])
    expect(init?.headers).toMatchObject({ "X-Lnclass-Request": "1" })
    expect(JSON.parse(String(init?.body))).toEqual({ name: "push_opened", delivery: "result:abc" })
    isCut = true
    await click(url)
    expect(worker.opened).toEqual([url, url])
  })
})
