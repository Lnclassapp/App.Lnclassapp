// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest"
import * as store from "#web/screens/offline/store.ts"
import { copy, type FakeDatabases, freshPhone, KEY, OTHER, pack, setMeta } from "./support.ts"

let databases: FakeDatabases
let deletedCaches: string[]
beforeEach(() => {
  vi.restoreAllMocks()
  ;({ databases, deletedCaches } = freshPhone())
})
const ids = async (key = KEY, options = {}) => (await store.listCopies(key, options)).map((kept) => kept.client_copy_id)

describe("clé d'appareil", () => {
  it("currentKey lit la balise de la page, null sans elle", () => {
    expect(store.currentKey()).toBe(KEY)
    setMeta("lnclass-offline-key", null)
    expect(store.currentKey()).toBeNull()
  })

  it("rememberKey range la clé et rend la précédente", () => {
    expect([store.rememberKey(KEY), store.rememberKey(OTHER), store.rememberKey(OTHER)]).toEqual([null, KEY, OTHER])
  })

  it("une base par clé ; une clé illisible est refusée", async () => {
    const database = await store.openDb(KEY)
    expect(["packs", "copies"].map((name) => database.objectStoreNames.contains(name))).toEqual([true, true])
    expect([...databases.databases.keys()]).toEqual([`lnclass-offline-${KEY}`])
    for (const key of ["../x", ""])
      await expect(store.openDb(key)).rejects.toMatchObject({ name: "OfflineStoreError", code: "invalid_key" })
  })
})

it("une base ouverte ici se ferme quand un autre onglet veut l'effacer", async () => {
  const database = await store.openDb(KEY)
  const close = vi.spyOn(database, "close")
  database.onversionchange?.(new Event("versionchange") as IDBVersionChangeEvent)
  expect(close).toHaveBeenCalledOnce()
})

describe("paquets", () => {
  it("se range et se relit ; absent : null", async () => {
    expect(await store.getPack(KEY, "ex1")).toBeNull()
    await store.putPack(KEY, pack())
    expect(await store.getPack(KEY, "ex1")).toMatchObject(pack())
  })

  it("de plus de 30 jours : ni rendu ni gardé", async () => {
    await store.putPack(KEY, pack())
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 31 * 86_400_000)
    expect(await store.getPack(KEY, "ex1")).toBeNull()
    now.mockRestore()
    expect(await store.getPack(KEY, "ex1")).toBeNull()
  })

  it("deletePack retire celui d'un exercice, sans toucher aux autres", async () => {
    await store.putPack(KEY, pack("ex1"))
    await store.putPack(KEY, pack("ex2"))
    await store.deletePack(KEY, "ex1")
    await store.deletePack(KEY, "absent")
    expect(await store.getPack(KEY, "ex1")).toBeNull()
    expect(await store.getPack(KEY, "ex2")).toMatchObject({ token: "tok" })
  })
})

describe("copies", () => {
  it("en attente par défaut, triées par heure de rendu, filtrées par statut", async () => {
    await store.putCopy(KEY, copy("a"))
    await store.putCopy(KEY, copy("b", { submitted_at: "2026-11-12T09:00:00Z" }))
    expect(await ids()).toEqual(["b", "a"])
    expect(await ids(KEY, { status: "pending" })).toEqual(["b", "a"])

    expect(await store.updateCopy(KEY, "a", { status: "rejected", reason: "stale" })).toMatchObject({
      client_copy_id: "a",
      status: "rejected",
    })
    expect(await ids(KEY, { status: "pending" })).toEqual(["b"])
    expect((await store.listCopies(KEY, { status: "rejected" })).map(({ reason }) => reason)).toEqual(["stale"])
    await store.deleteCopy(KEY, "b")
    expect(await ids()).toEqual(["a"])
  })

  it("updateCopy ne change jamais l'identifiant et refuse une copie absente", async () => {
    await store.putCopy(KEY, copy("a"))
    expect(await store.updateCopy(KEY, "a", { client_copy_id: "zzz", status: "synced" })).toMatchObject({ client_copy_id: "a" })
    await expect(store.updateCopy(KEY, "nope", {})).rejects.toMatchObject({ code: "not_found" })
  })

  it("sans identifiant, ou un paquet sans exercice : refusé", async () => {
    await expect(store.putCopy(KEY, copy(""))).rejects.toMatchObject({ code: "invalid" })
    await expect(store.putPack(KEY, pack(""))).rejects.toMatchObject({ code: "invalid" })
  })

  it("celles d'une clé ne sont jamais vues par l'autre", async () => {
    await store.putCopy(KEY, copy("a"))
    expect(await ids(OTHER)).toEqual([])
  })
})

describe("pannes", () => {
  it("stockage plein : « quota », avec sa cause", async () => {
    const cause = new DOMException("plein", "QuotaExceededError")
    databases.failNextPut = cause
    await expect(store.putCopy(KEY, copy("a"))).rejects.toMatchObject({ name: "OfflineStoreError", code: "quota", cause })
  })

  it("IndexedDB absent ou refusé : « unavailable »", async () => {
    vi.stubGlobal("indexedDB", undefined)
    await expect(store.listCopies(KEY)).rejects.toMatchObject({ code: "unavailable" })
    vi.stubGlobal("indexedDB", databases)
    databases.failOpen = new DOMException("refusé", "SecurityError")
    await expect(store.putPack(KEY, pack())).rejects.toMatchObject({ code: "unavailable" })
  })
})

describe("purge", () => {
  it("vide la base et les pages de la clé, pas celles d'une autre", async () => {
    await store.putCopy(KEY, copy("a"))
    await store.putCopy(OTHER, copy("z"))
    await store.purgeKey(KEY)
    expect([...databases.databases.keys()]).toEqual([`lnclass-offline-${OTHER}`])
    expect(deletedCaches).toEqual([`lnclass-pages-${KEY}`])
  })

  it("keepQueue ne garde que les copies en attente", async () => {
    await store.putPack(KEY, pack())
    await store.putCopy(KEY, copy("a"))
    await store.putCopy(KEY, copy("b", { status: "synced" }))
    await store.putCopy(KEY, copy("c", { status: "rejected" }))
    await store.purgeKey(KEY, { keepQueue: true })
    expect(await ids()).toEqual(["a"])
    expect(await store.getPack(KEY, "ex1")).toBeNull()
    expect(deletedCaches).toEqual([`lnclass-pages-${KEY}`])
  })

  it("tente tout, puis remonte l'erreur du cache", async () => {
    vi.stubGlobal("caches", { delete: () => Promise.reject(new Error("caches en panne")) })
    await store.putCopy(KEY, copy("a"))
    await expect(store.purgeKey(KEY)).rejects.toMatchObject({ code: "purge_failed" })
    expect(databases.databases.size).toBe(0)
  })

  it("runBeforePurge joue tout dans l'ordre ; un échec remonte après les autres ; on peut se désinscrire", async () => {
    const calls: string[] = []
    const say = (word: string) => async () => void calls.push(word)
    const stops = [
      store.registerBeforePurge(say("un")),
      store.registerBeforePurge(async () => {
        calls.push("deux")
        throw new Error("envoi impossible")
      }),
      store.registerBeforePurge(say("trois")),
    ]
    await expect(store.runBeforePurge()).rejects.toMatchObject({ code: "before_purge", errors: [expect.any(Error)] })
    stops[0]?.()
    await expect(store.runBeforePurge()).rejects.toThrow("envoi impossible")
    expect(calls).toEqual(["un", "deux", "trois", "deux", "trois"])
    for (const stop of stops) stop()
    await store.runBeforePurge()
  })
})
