import type { KeptCopy } from "@lnclass/trial-queue"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { idbCopyStore } from "../../src/lib/copy-store.ts"
import { phone } from "../../src/lib/db.ts"
import { AWA, blankPhone } from "../support.ts"

const copy = (id: string): KeptCopy => ({
  client_copy_id: id,
  exercise_public_id: "e",
  pack_token: "t",
  answers: {},
  started_at: "2026-12-28T08:00:00.000Z",
  submitted_at: "2026-12-28T08:01:00.000Z",
  student_public_id: AWA.public_id,
  status: "pending",
  provisional_percent: 50,
  server_percent: null,
  reason: null,
})

beforeEach(blankPhone)

describe("les copies sur le disque", () => {
  it("relit ce qui est écrit, et signale l'illisible sans le jeter", async () => {
    const store = idbCopyStore()
    await store.write(copy("a"))
    await phone.put("copies", "b", { client_copy_id: "b" })
    await phone.put("copies", "c", copy("autre"))
    expect(await store.readAll()).toEqual({ copies: [copy("a")], corrupt: ["b", "c"] })
    expect((await phone.entries("copies")).length).toBe(3)
  })

  it("chaque écriture d'une copie est « strict »", async () => {
    const begin = vi.spyOn(IDBDatabase.prototype, "transaction")
    const store = idbCopyStore()
    await store.write(copy("a"))
    await store.update?.("a", (saved) => (saved ? { ...saved, status: "synced", server_percent: 80 } : null))
    expect(begin.mock.calls.map(([, , options]) => options?.durability)).toEqual(["strict", "strict"])
    begin.mockRestore()
    expect((await store.readAll()).copies[0]).toMatchObject({ status: "synced", server_percent: 80 })
  })
})
