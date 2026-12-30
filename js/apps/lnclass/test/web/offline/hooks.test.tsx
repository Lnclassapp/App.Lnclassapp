// @vitest-environment happy-dom
import { act, type ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { OfflineBanner } from "#web/components/offline-banner.tsx"
import { callApi } from "#web/lib/api.ts"
import { noteServed } from "#web/lib/served.ts"
import * as store from "#web/screens/offline/store.ts"
import { QUEUE_EVENT, SENDING_EVENT } from "#web/screens/offline/sync.ts"
import { useLaunch } from "#web/screens/offline/use-launch.ts"
import { useSession } from "#web/screens/offline/use-session.ts"
import { useSync } from "#web/screens/offline/use-sync.ts"
import { PendingCopies } from "#web/screens/shared/offline/pending-copies.tsx"
import { mount, one, press, texts } from "../communication/support.tsx"
import { copy, type FakeDatabases, freshPhone, KEY, OTHER, pack, quiet, setMeta, setOnline, settle } from "./support.ts"

const [STUDENT, TEACHER] = ["student", "teacher"] as const
let databases: FakeDatabases
let deletedCaches: string[]
beforeEach(() => {
  vi.restoreAllMocks()
  ;({ databases, deletedCaches } = freshPhone())
  setOnline(true)
})
const Hook = ({ use }: { use: () => void }) => {
  use()
  return null
}
const open = async (node: ReactNode) => {
  const page = await mount(node)
  await act(settle)
  return page
}
const fire = (name: string, detail: object | null = null) =>
  act(async () => {
    window.dispatchEvent(new CustomEvent(name, { detail }))
    await settle()
  })
const pending = async (key = KEY) => (await store.listCopies(key, { status: "pending" })).map((one) => one.client_copy_id)

describe("useSync : la file part à l'ouverture, au retour du réseau et avant la déconnexion", () => {
  const network = (reply: (copies: { client_copy_id: string }[]) => Response) => {
    const calls: number[] = []
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const { copies } = JSON.parse(String(init.body))
      calls.push(copies.length)
      return reply(copies)
    })
    return calls
  }
  const accepted = (copies: { client_copy_id: string }[]) =>
    Response.json({ results: copies.map(({ client_copy_id }) => ({ client_copy_id, status: "synced", percent: 10, url: "/r" })) })

  it("à l'ouverture, puis au retour du réseau", async () => {
    const calls = network(accepted)
    await store.putCopy(KEY, copy("a"))
    await open(<Hook use={useSync} />)
    expect(calls).toEqual([1])
    await store.putCopy(KEY, copy("b"))
    await fire("online")
    expect(calls).toEqual([1, 1])
  })

  it("avant la purge ; elle est bloquée si l'envoi échoue ou si des copies attendent", async () => {
    quiet("warn")
    network(accepted)
    await open(<Hook use={useSync} />)
    await store.putCopy(KEY, copy("a"))
    await store.runBeforePurge()
    expect(await pending()).toEqual([])

    await store.putCopy(KEY, copy("b"))
    network(() => Response.json({}, { status: 500 }))
    await expect(store.runBeforePurge()).rejects.toMatchObject({ code: "before_purge" })
    network(() => Response.json({ results: [{ client_copy_id: "b", status: "rejected", reason: "locked" }] }))
    await expect(store.runBeforePurge()).rejects.toMatchObject({ code: "before_purge" })
  })

  it("un échec est dit dans la console, jamais avalé", async () => {
    const [warnings, errors] = [quiet("warn"), quiet("error")]
    await store.putCopy(KEY, copy("a"))
    network(() => Response.json({}, { status: 500 }))
    await open(<Hook use={useSync} />)
    expect(warnings).toEqual([["Envoi des copies hors ligne impossible", "http_500"]])
    databases.failOpen = new Error("cassé")
    await fire("online")
    expect(errors).toHaveLength(1)
  })
})

describe("PendingCopies : « Copies à envoyer » de l'accueil", () => {
  const box = (page: HTMLElement) => one(page, "#offline_queue")

  it("caché quand la file est vide, ou sans clé de page", async () => {
    expect(box(await open(<PendingCopies />)).hidden).toBe(true)
    await store.putCopy(KEY, copy("a"))
    setMeta("lnclass-offline-key", null)
    expect(box(await open(<PendingCopies />)).hidden).toBe(true)
  })

  it("compte les copies, dit « Envoi… », puis l'échec tant que des copies attendent", async () => {
    await store.putCopy(KEY, copy("a"))
    const page = await open(<PendingCopies />)
    expect(box(page).hidden).toBe(false)
    expect(box(page).textContent).toBe("1 copie à envoyer")
    await store.putCopy(KEY, copy("b"))
    await fire(SENDING_EVENT)
    expect(box(page).textContent).toBe("Envoi…")
    await fire(QUEUE_EVENT, { error: "http_500" })
    expect(box(page).textContent).toBe("2 copies à envoyerEnvoi impossible pour l’instant. Les copies repartiront toutes seules.")
    await fire(QUEUE_EVENT, { error: null })
    expect(box(page).textContent).toBe("2 copies à envoyer")
  })

  it("une copie envoyée se dit une fois, puis quitte le téléphone", async () => {
    await store.putCopy(KEY, copy("a", { status: "synced", server_percent: 75 }))
    const page = await open(<PendingCopies />)
    expect(one(page, "[role=status]").textContent).toBe("Copie envoyée · 15/20")
    await fire(QUEUE_EVENT)
    expect(one(page, "[role=status]").textContent).toBe("Copie envoyée · 15/20")
    expect(await store.listCopies(KEY)).toEqual([])
    expect(box(await open(<PendingCopies />)).hidden).toBe(true)
  })

  it("une copie envoyée sans note se dit « À refaire »", async () => {
    await store.putCopy(KEY, copy("a", { status: "synced", server_percent: 0, earns_grade: false }))
    expect(one(await open(<PendingCopies />), "[role=status]").textContent).toBe("Copie envoyée · À refaire")
  })

  it("une copie refusée : motif, titre du paquet gardé, et « J'ai compris » la retire", async () => {
    await store.putPack(KEY, pack())
    await store.putCopy(KEY, copy("a", { status: "rejected", reason: "stale" }))
    await store.putCopy(KEY, copy("b", { status: "rejected", reason: "inconnu", exercise_public_id: "ex2" }))
    const page = await open(<PendingCopies />)
    expect(texts(page, "li p")).toEqual(["Exercice modifié depuis : copie non comptée.", "La méiose", "Copie refusée par le serveur.", ""])
    await press(page.querySelector("li button") as HTMLElement)
    await act(settle)
    expect((await store.listCopies(KEY)).map((kept) => kept.client_copy_id)).toEqual(["b"])
    expect(page.querySelectorAll("li")).toHaveLength(1)
  })

  it("une base illisible est écrite dans la console", async () => {
    const errors = quiet("error")
    databases.failOpen = new Error("boum")
    await open(<PendingCopies />)
    expect(errors).toHaveLength(1)
  })
})

describe("useSession : la clé d'appareil et la déconnexion", () => {
  let posted: { type: string; key: string }[]
  let calls: string[]
  beforeEach(() => {
    posted = []
    calls = []
    const worker = { postMessage: (message: { type: string; key: string }) => posted.push(message) }
    const container = Object.assign(new EventTarget(), { controller: worker, ready: Promise.resolve({ active: worker }) })
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: container })
    vi.stubGlobal("fetch", async (url: string, { method = "GET" }: RequestInit = {}) => {
      calls.push(`${method} ${url}`)
      return Response.json({ redirect: "/" })
    })
  })
  const logout = () => callApi("/session", { method: "delete" })
  const forget = { type: "lnclass:forget", key: KEY }

  it("la clé part au programme d'arrière-plan, et de nouveau s'il change", async () => {
    await open(<Hook use={useSession} />)
    expect(posted).toEqual([{ type: "lnclass:key", key: KEY }])
    navigator.serviceWorker.dispatchEvent(new Event("controllerchange"))
    expect(posted).toHaveLength(2)
    expect(deletedCaches).toEqual([])
  })

  it("page sans clé : rien n'est envoyé ni purgé, la déconnexion part telle quelle", async () => {
    setMeta("lnclass-offline-key", null)
    await open(<Hook use={useSession} />)
    await logout()
    expect([posted, deletedCaches, calls]).toEqual([[], [], ["DELETE /api/session"]])
  })

  it("un autre compte : les pages et paquets de l'ancien partent, sa file en attente reste", async () => {
    await store.putPack(OTHER, pack())
    await store.putCopy(OTHER, copy("c1"))
    await store.putCopy(OTHER, copy("c2", { status: "rejected" }))
    store.rememberKey(OTHER)
    await open(<Hook use={useSession} />)
    expect(deletedCaches).toEqual([`lnclass-pages-${OTHER}`])
    expect(await store.getPack(OTHER, "ex1")).toBeNull()
    expect((await store.listCopies(OTHER)).map((kept) => kept.client_copy_id)).toEqual(["c1"])
    expect(store.rememberKey(KEY)).toBe(KEY)
  })

  it("une purge de l'ancienne clé en échec est signalée ; la nouvelle clé part quand même", async () => {
    const errors = quiet("error")
    store.rememberKey(OTHER)
    vi.stubGlobal("caches", { delete: () => Promise.reject(new Error("boum")) })
    await open(<Hook use={useSession} />)
    expect(errors).toHaveLength(1)
    expect(posted).toEqual([{ type: "lnclass:key", key: KEY }])
  })

  it("déconnexion : envoi de la file, purge, oubli, puis seulement la requête", async () => {
    const stop = store.registerBeforePurge(async () => void calls.push("envoi"))
    await store.putPack(KEY, pack())
    vi.stubGlobal("caches", { delete: async (name: string) => calls.push(name) > 0 })
    await open(<Hook use={useSession} />)
    await logout()
    stop()
    expect(calls).toEqual(["envoi", `lnclass-pages-${KEY}`, "DELETE /api/session"])
    expect(posted.at(-1)).toEqual(forget)
    expect(databases.databases.size).toBe(0)
  })

  it("une purge en échec est signalée ; l'oubli et la déconnexion partent", async () => {
    const errors = quiet("error")
    vi.stubGlobal("caches", { delete: () => Promise.reject(new Error("boum")) })
    await open(<Hook use={useSession} />)
    await logout()
    expect(errors).toHaveLength(1)
    expect([posted.at(-1), calls]).toEqual([forget, ["DELETE /api/session"]])
  })

  it("file non envoyée : elle est gardée, jamais de copie perdue", async () => {
    const errors = quiet("error")
    await store.putCopy(KEY, copy("c1"))
    const stop = store.registerBeforePurge(() => Promise.reject(new Error("hors ligne")))
    await open(<Hook use={useSession} />)
    await logout()
    stop()
    expect([errors.length, await pending(), calls]).toEqual([1, ["c1"], ["DELETE /api/session"]])
  })

  it("envoi trop long et base bloquée par un autre onglet : la déconnexion part en deux secondes, la copie reste", async () => {
    const errors = quiet("error")
    await store.putCopy(KEY, copy("c1"))
    const never = new Promise<void>(() => undefined)
    const stop = store.registerBeforePurge(() => never)
    vi.stubGlobal("caches", { delete: () => never })
    await open(<Hook use={useSession} />)
    vi.useFakeTimers()
    try {
      const done = logout()
      await vi.advanceTimersByTimeAsync(900)
      expect(calls).toEqual([])
      await vi.advanceTimersByTimeAsync(1_200)
      await done
    } finally {
      vi.useRealTimers()
      stop()
    }
    expect([calls, errors.length, posted.at(-1), await pending()]).toEqual([["DELETE /api/session"], 2, forget, ["c1"]])
  })

  it("les autres envois ne purgent rien", async () => {
    await open(<Hook use={useSession} />)
    await callApi("/session", { method: "post" })
    await callApi("/profile/pin", { method: "delete" })
    expect([deletedCaches, posted.length]).toEqual([[], 1])
  })
})

describe("bandeau « Hors ligne »", () => {
  const banner = async () => one(await open(<OfflineBanner role={STUDENT} />), "#offline_status")
  const saved = new Date(2026, 10, 5, 9, 7).toISOString()

  it("caché en ligne ; visible à la perte du réseau, caché à son retour", async () => {
    const element = await banner()
    expect(element.hidden).toBe(true)
    setOnline(false)
    await fire("offline")
    expect([element.hidden, element.textContent]).toEqual([false, "Hors ligne. Tu lis une page gardée sur ton téléphone."])
    setOnline(true)
    await fire("online")
    expect(element.hidden).toBe(true)
  })

  it("page gardée : la date où elle l'a été ; une balise illisible est ignorée", async () => {
    setMeta("lnclass-offline-served", saved)
    expect((await banner()).textContent).toBe("Hors ligne. Tu lis une page gardée sur ton téléphone. Gardée le 05/11 à 09:07")
    setMeta("lnclass-offline-served", "pas une date")
    expect((await banner()).hidden).toBe(true)
  })

  it("page gardée : le bandeau part au retour du réseau, et revient avec sa date si le réseau se recoupe", async () => {
    setMeta("lnclass-offline-served", saved)
    const element = await banner()
    expect(element.hidden).toBe(false)
    await fire("online")
    expect(element.hidden).toBe(true)
    setOnline(false)
    await fire("offline")
    expect([element.hidden, element.textContent]).toEqual([false, expect.stringContaining("Gardée le 05/11 à 09:07")])
  })

  it("l'équipe et la direction n'en ont pas", async () => {
    for (const role of ["team", "school_admin"] as const) expect((await open(<OfflineBanner role={role} />)).innerHTML).toBe("")
  })

  // En dernier : une visite remplace pour de bon ce que disait la balise de la page.
  it("après une visite dans l'application, c'est l'écran lu qui compte", async () => {
    const element = await banner()
    await act(async () => noteServed(saved))
    expect(element.textContent).toContain("Gardée le 05/11 à 09:07")
    await act(async () => noteServed(null))
    expect(element.hidden).toBe(true)
  })
})

describe("useLaunch : ouverture de l'application", () => {
  let asked: string[]
  const answers = (response: () => Response) => {
    asked = []
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url)
      return response()
    })
  }
  const location = () => ({
    reload: vi.spyOn(window.location, "reload").mockImplementation(() => {}),
    replace: vi.spyOn(window.location, "replace").mockImplementation(() => {}),
  })
  const page = (scripts = "") => new Response(`<html>${scripts}</html>`, { headers: { "Content-Type": "text/html" } })
  beforeEach(() => {
    window.location.href = "http://localhost:3000/students"
  })

  it("page du réseau : rien", async () => {
    answers(page)
    await open(<Hook use={useLaunch} />)
    expect(asked).toEqual([])
  })

  it("page gardée : relue au serveur avec « source=app », qui date l'ouverture", async () => {
    const { reload, replace } = location()
    setMeta("lnclass-launch-served", "2026-11-05T09:07:00.000Z")
    answers(page)
    await open(<Hook use={useLaunch} />)
    expect(asked).toEqual(["http://localhost:3000/students?source=app"])
    expect([reload.mock.calls, replace.mock.calls]).toEqual([[], []])
    expect(document.querySelector('meta[name="lnclass-launch-served"]')).toBeNull()
  })

  it.each<[string, () => Response, "reload" | "replace"]>([
    ["une application plus récente que la page gardée repart du serveur", () => page('<script src="/assets/main-NEW1.js">'), "reload"],
    ["une panne aussi", () => new Response("", { status: 500 }), "reload"],
    [
      "un renvoi (rôle changé, session perdue) est suivi",
      () => Object.defineProperties(page(), { redirected: { value: true }, url: { value: "http://localhost:3000/login" } }),
      "replace",
    ],
  ])("%s", async (_, response, expected) => {
    const calls = location()
    setMeta("lnclass-launch-served", "2026-11-05T09:07:00.000Z")
    answers(response)
    await open(<Hook use={useLaunch} />)
    expect(calls[expected]).toHaveBeenCalledOnce()
    if (expected === "replace") expect(calls.replace).toHaveBeenCalledWith("http://localhost:3000/login")
  })

  it("hors ligne, le programme rend la page gardée : elle reste, avec le bandeau", async () => {
    const { reload } = location()
    setMeta("lnclass-launch-served", "2026-11-05T09:07:00.000Z")
    answers(() => new Response("", { headers: { "X-Lnclass-Saved-At": new Date(2026, 10, 5, 9, 7).toISOString() } }))
    const root = await open(
      <>
        <Hook use={useLaunch} />
        <OfflineBanner role={TEACHER} />
      </>,
    )
    expect(one(root, "#offline_status").textContent).toContain("Gardée le 05/11 à 09:07")
    expect(reload).not.toHaveBeenCalled()
  })
})
