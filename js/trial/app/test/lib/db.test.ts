import { beforeEach, describe, expect, it, vi } from "vitest"
import { createDb, StorageError, type Upgrade } from "../../src/lib/db.ts"
import { blankPhone } from "../support.ts"

const first: Upgrade = (db) => void db.createObjectStore("notes")
const second: Upgrade = (db) => void db.createObjectStore("later")
const open = (upgrades: Upgrade[] = [first], blockedAfter?: number) => createDb<"notes" | "later">("essai", upgrades, blockedAfter)
const reasonOf = (work: Promise<unknown>) =>
  work.then(
    () => "réussi",
    (error: unknown) => (error instanceof StorageError ? error.reason : error),
  )

beforeEach(blankPhone)

describe("la base du téléphone", () => {
  it("garde une valeur après fermeture et réouverture", async () => {
    await open().put("notes", "a", { n: 1 })
    expect(await open().get("notes", "a")).toEqual({ n: 1 })
  })

  it("écrit en « strict » ce qui doit survivre à l'app tuée, et rien d'autre", async () => {
    const begin = vi.spyOn(IDBDatabase.prototype, "transaction")
    const db = open()
    await db.put("notes", "a", 1, { strict: true })
    await db.put("notes", "b", 1)
    await db.update("notes", "a", () => 2, { strict: true })
    expect(begin.mock.calls.map(([, , options]) => options?.durability)).toEqual(["strict", "default", "strict"])
    begin.mockRestore()
  })

  it("ne dit « écrit » qu'à la fin de la transaction, pas à la fin de la demande", async () => {
    const order: string[] = []
    const db = open()
    await db.put("notes", "a", 0)
    const real = IDBDatabase.prototype.transaction
    const begin = vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) {
      const tx = real.apply(this, args)
      tx.addEventListener("complete", () => order.push("complete"))
      return tx
    })
    await db.put("notes", "a", 1).then(() => order.push("écrit"))
    begin.mockRestore()
    expect(order).toEqual(["complete", "écrit"])
  })

  it("rejette si la transaction est annulée après la demande, comme un disque plein", async () => {
    const db = open()
    await db.put("notes", "a", 0)
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore) {
      const request = this.get("a")
      request.onsuccess = () => this.transaction.abort()
      return request
    })
    expect(await reasonOf(db.put("notes", "a", 1))).toBe("unavailable")
    put.mockRestore()
    expect(await db.get("notes", "a")).toBe(0)
  })

  it("dit « plein » quand le téléphone n'a plus de place", async () => {
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new DOMException("plein", "QuotaExceededError")
    })
    expect(await reasonOf(open().put("notes", "a", 1))).toBe("full")
    put.mockRestore()
  })

  it("dit « indisponible » quand le navigateur refuse la base, et réessaie la fois d'après", async () => {
    const db = open()
    const refuse = vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new DOMException("privé", "SecurityError")
    })
    expect(await reasonOf(db.get("notes", "a"))).toBe("unavailable")
    refuse.mockRestore()
    expect(await db.get("notes", "a")).toBeUndefined()
  })

  it("n'applique que les étapes qui manquent, et garde ce qui était écrit", async () => {
    const old = open()
    await old.put("notes", "a", 1)
    const again = vi.fn(first)
    const db = open([again, second])
    expect(await db.get("notes", "a")).toBe(1)
    await db.put("later", "b", 2)
    expect(again).not.toHaveBeenCalled()
  })

  it("lâche la base quand une version plus récente la demande", async () => {
    const old = open()
    await old.put("notes", "a", 1)
    expect(await reasonOf(open([first, second], 50).get("later", "a"))).toBe("réussi")
    expect(await reasonOf(old.get("notes", "a"))).toBe("outdated")
  })

  it("dit « bloquée » quand une autre page ne lâche pas la base", async () => {
    await new Promise<void>((resolve) => {
      const request = indexedDB.open("essai", 1)
      request.onupgradeneeded = () => void request.result.createObjectStore("notes")
      request.onsuccess = () => resolve()
    })
    expect(await reasonOf(open([first, second], 30).get("later", "a"))).toBe("blocked")
  })

  it("rouvre la base qu'Android a fermée", async () => {
    const db = open()
    await db.put("notes", "a", 1)
    const begin = vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementationOnce(() => {
      throw new DOMException("fermée", "InvalidStateError")
    })
    expect(await db.get("notes", "a")).toBe(1)
    begin.mockRestore()
  })

  it("efface un compte par son préfixe, jamais le voisin", async () => {
    const db = open()
    for (const key of ["a|1", "a|2", "ab|1", "b|1"]) await db.put("notes", key, 1)
    await db.removeByPrefix("notes", "a|")
    expect((await db.entries("notes")).map(([key]) => key)).toEqual(["ab|1", "b|1"])
  })

  it("mises à jour en même temps : aucune n'écrase l'autre", async () => {
    const one = open()
    const other = open()
    await one.put("notes", "n", 0)
    const add = (value: unknown) => Number(value) + 1
    await Promise.all(Array.from({ length: 20 }, (_, index) => (index % 2 ? one : other).update("notes", "n", add)))
    expect(await one.get("notes", "n")).toBe(20)
  })

  it("mise à jour qui échoue : l'erreur remonte, l'ancienne valeur reste ; null ne change rien", async () => {
    const db = open()
    await db.put("notes", "n", 7)
    await db.update("notes", "n", () => null)
    const fail = db.update("notes", "n", () => {
      throw new Error("refusé")
    })
    await expect(fail).rejects.toThrow("refusé")
    expect(await db.get("notes", "n")).toBe(7)
  })
})
