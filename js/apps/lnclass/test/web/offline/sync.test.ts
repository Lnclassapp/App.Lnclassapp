// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest"
import * as store from "#web/screens/offline/store.ts"
import { BATCH_SIZE, flush, QUEUE_EVENT, SENDING_EVENT, type SyncSummary } from "#web/screens/offline/sync.ts"
import { copy, freshPhone, KEY, OTHER, quiet, setMeta, setOnline } from "./support.ts"

type Sent = { url: string; init: RequestInit; copies: Record<string, unknown>[] }
let sent: Sent[]
let answer: (copies: Sent["copies"]) => unknown
let events: { type: string; detail: SyncSummary }[]
const note = (event: Event) => void events.push({ type: event.type, detail: { ...(event as CustomEvent<SyncSummary>).detail } })
window.addEventListener(QUEUE_EVENT, note)
window.addEventListener(SENDING_EVENT, note)

const results = (result: (id: string) => object) => (copies: Sent["copies"]) => ({
  results: copies.map(({ client_copy_id }) => ({ client_copy_id, ...result(String(client_copy_id)) })),
})
beforeEach(() => {
  vi.restoreAllMocks()
  freshPhone()
  setOnline(true)
  sent = []
  events = []
  answer = results((id) => ({ status: "synced", percent: 50, url: `/sessions/${id}/result` }))
})
const fetchImpl = async (url: unknown, init: RequestInit = {}) => {
  const { copies } = JSON.parse(String(init.body))
  sent.push({ url: String(url), init, copies })
  return Response.json(answer(copies))
}
const run = () => flush({ fetchImpl })
const failing = (response: () => Response | Promise<Response>) => flush({ fetchImpl: async () => response() })
const saved = () => store.listCopies(KEY)
const idsSent = () => sent.flatMap(({ copies }) => copies.map((one) => one.client_copy_id))

describe("envoi", () => {
  it("part avec l'en-tête de l'application, sans la note locale ni le statut", async () => {
    await store.putCopy(KEY, copy("a"))
    await run()
    expect(sent).toHaveLength(1)
    const [{ url, init, copies } = {} as Sent] = sent
    expect([url, init.method, init.credentials]).toEqual(["/api/offline_copies", "POST", "same-origin"])
    expect(init.headers).toMatchObject({ "Content-Type": "application/json", "X-Lnclass-Request": "1" })
    expect(Object.keys(copies[0] ?? {}).sort()).toEqual([
      "answers",
      "client_copy_id",
      "exercise_public_id",
      "pack_token",
      "started_at",
      "submitted_at",
    ])
  })

  it.each([
    ["synced", 50],
    ["already_synced", 80],
  ])("%s : la copie prend la note du serveur et le lien du résultat", async (status, percent) => {
    await store.putCopy(KEY, copy("a"))
    answer = results(() => ({ status, percent, url: "/r" }))
    expect(await run()).toMatchObject({ synced: 1, pending: 0, error: null })
    expect(await saved()).toMatchObject([{ status: "synced", server_percent: percent, result_url: "/r" }])
  })

  it("jamais les copies d'une autre clé, ni rien sans clé", async () => {
    await store.putCopy(KEY, copy("mine"))
    await store.putCopy(OTHER, copy("theirs"))
    await run()
    expect(idsSent()).toEqual(["mine"])
    expect(await store.listCopies(OTHER)).toMatchObject([{ status: "pending" }])
    setMeta("lnclass-offline-key", null)
    await run()
    expect(sent).toHaveLength(1)
  })

  it("par 20 au plus, sans requête pour une file vide", async () => {
    await run()
    expect([BATCH_SIZE, sent.length]).toEqual([20, 0])
    for (let index = 10; index < 55; index += 1) await store.putCopy(KEY, copy(`c${index}`, { submitted_at: `2026-11-12T10:${index}:00Z` }))
    await run()
    expect(sent.map(({ copies }) => copies.length)).toEqual([20, 20, 5])
  })

  it("hors ligne : rien n'est tenté ; deux déclenchements ensemble : un seul envoi", async () => {
    await store.putCopy(KEY, copy("a"))
    setOnline(false)
    await run()
    expect(sent).toHaveLength(0)
    setOnline(true)
    await Promise.all([run(), run()])
    expect(sent).toHaveLength(1)
  })

  it("l'horloge de l'appareil n'empêche jamais l'envoi : le serveur décide", async () => {
    await store.putCopy(KEY, copy("old", { submitted_at: "2020-01-01T00:00:00Z" }))
    expect(await run()).toMatchObject({ synced: 1 })
  })

  it("la page sait que l'envoi commence, puis que la file a changé", async () => {
    await store.putCopy(KEY, copy("a"))
    await run()
    expect(events.map(({ type }) => type)).toEqual([SENDING_EVENT, QUEUE_EVENT])
  })
})

describe("refus", () => {
  it.each([
    ["stale", "rejected"],
    ["forbidden", "rejected"],
    ["invalid", "rejected"],
    ["wrong_owner", "rejected"],
    ["expired", "rejected"],
    ["paused", "pending"],
    ["locked", "pending"],
    ["error", "pending"],
  ])("%s : la copie est %s, avec son motif", async (reason, status) => {
    await store.putCopy(KEY, copy("a"))
    answer = results(() => ({ status: "rejected", reason }))
    const isLost = status === "rejected" ? 1 : 0
    expect(await run()).toMatchObject({ rejected: isLost, pending: 1 - isLost, expired: reason === "expired" ? 1 : 0 })
    expect(await saved()).toMatchObject([{ status, reason }])
  })
})

describe("échec : la file reste, l'erreur est dite", () => {
  it.each<[string, () => Response | Promise<Response>]>([
    ["network", () => Promise.reject(new TypeError("Failed to fetch"))],
    ...[413, 422, 429, 500].map((status): [string, () => Response] => [`http_${status}`, () => Response.json({}, { status })]),
    ["auth", () => Response.json({}, { status: 401 })],
    ["auth", () => Object.defineProperty(Response.json({}), "redirected", { value: true })],
    ["auth", () => new Response("<html>", { headers: { "Content-Type": "text/html; charset=utf-8" } })],
    ["unreadable", () => new Response("{", { headers: { "Content-Type": "application/json" } })],
  ])("%s", async (error, response) => {
    await store.putCopy(KEY, copy("a"))
    expect(await failing(response)).toMatchObject({ error, pending: 1 })
    expect(await saved()).toMatchObject([{ status: "pending" }])
    expect(events.at(-1)).toMatchObject({ type: QUEUE_EVENT, detail: { error } })
  })

  it("une copie absente de la réponse reste en attente", async () => {
    await store.putCopy(KEY, copy("a"))
    answer = () => ({ results: [] })
    await run()
    expect(await saved()).toMatchObject([{ status: "pending" }])
  })

  it("une panne de la file locale n'empêche pas l'événement de fin", async () => {
    await store.putCopy(KEY, copy("a"))
    quiet("error")
    const broken: typeof fetch = async (url, init) => {
      vi.stubGlobal("indexedDB", undefined)
      return fetchImpl(url, init)
    }
    expect(await flush({ fetchImpl: broken })).toMatchObject({ error: "store" })
    expect(events.at(-1)?.type).toBe(QUEUE_EVENT)
  })

  it("une copie non mise à jour n'arrête pas les suivantes", async () => {
    await store.putCopy(KEY, copy("a"))
    await store.putCopy(KEY, copy("b"))
    quiet("error")
    const vanishing: typeof fetch = async (url, init) => {
      await store.deleteCopy(KEY, "a")
      return fetchImpl(url, init)
    }
    expect(await flush({ fetchImpl: vanishing })).toMatchObject({ error: "store" })
    expect(await saved()).toMatchObject([{ client_copy_id: "b", status: "synced" }])
  })
})
