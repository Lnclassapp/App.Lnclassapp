import { expect, test } from "vitest"
import type { KeptCopy } from "../src/index.ts"
import { createMemoryStore } from "../src/testing/index.ts"
import { answersOf, gate, handInOffline, paper, setUp } from "./support.ts"

test("« kept » n'est tracé qu'une fois la copie au disque", async () => {
  const slow = gate()
  const memory = createMemoryStore()
  const store = {
    readAll: memory.readAll,
    write: async (copy: KeptCopy) => {
      await memory.write(copy)
      await slow.opened
    },
  }
  const phone = setUp({ store })
  const done = phone.queue.handIn(paper())
  await new Promise((resolve) => setImmediate(resolve))
  expect(phone.events).toEqual([])

  slow.open()
  const copy = await done
  expect(phone.events[0]).toEqual({ event: "kept", id: copy.client_copy_id })
})

test("si le téléphone ne peut pas écrire, handIn rejette, ne trace rien et n'envoie rien", async () => {
  const memory = createMemoryStore()
  const full = () => Promise.reject(new Error("disque plein"))
  const phone = setUp({ store: { readAll: memory.readAll, write: full, update: full } })
  await expect(phone.queue.handIn(paper())).rejects.toThrow("disque plein")
  await expect(phone.queue.handIn(paper("a"))).rejects.toThrow("disque plein")
  expect(phone.events).toEqual([])
  expect(phone.server.requests).toEqual([])
})

test("handIn n'attend pas l'envoi", async () => {
  const phone = setUp({ send: () => new Promise(() => undefined) })
  expect(await phone.queue.handIn(paper("a"))).toMatchObject({ client_copy_id: "a", status: "pending", provisional_percent: 80 })
})

test("sans compte connecté, la copie est refusée", async () => {
  const phone = setUp()
  phone.account.id = null
  await expect(phone.queue.handIn(paper("a"))).rejects.toThrow("Personne")
  expect(phone.store.disk.visible.size).toBe(0)
})

test.each([true, false])("rendre deux fois le même id ne garde que la première copie (update : %s)", async (atomic) => {
  const phone = setUp({ atomic })
  const both = await Promise.all([phone.queue.handIn(paper("a", "un")), phone.queue.handIn(paper("a", "deux"))])
  expect(both.map((copy) => copy.answers)).toEqual([answersOf("un"), answersOf("un")])
  await phone.queue.flush()
  await phone.queue.handIn(paper("a", "trois"))
  await phone.queue.flush()
  expect(phone.status("a")).toBe("synced")
  expect(phone.server.received.get("a")?.copy.answers).toEqual(answersOf("un"))
  expect(phone.store.disk.regressions).toEqual([])
})

test("l'id d'un autre compte n'est ni repris ni écrasé", async () => {
  const phone = setUp()
  await handInOffline(phone, ["a"])
  phone.account.id = "koffi"
  await expect(phone.queue.handIn(paper("a", "autre"))).rejects.toThrow("autre compte")
  expect(phone.store.disk.visible.get("a")).toMatchObject({ student_public_id: "awa", answers: answersOf("réponse a") })
})

test("changer ses réponses juste après avoir rendu ne change pas la copie", async () => {
  const phone = setUp({ atomic: false })
  const input = paper("a", "avant")
  const done = phone.queue.handIn(input)
  Object.assign(input.answers, answersOf("après"))
  expect((await done).answers).toEqual(answersOf("avant"))
})

test("list rend les copies du compte courant, la plus récente d'abord", async () => {
  const phone = setUp()
  await handInOffline(phone, ["a", "b", "c"])
  expect((await phone.queue.list()).map((copy) => copy.client_copy_id)).toEqual(["c", "b", "a"])
  phone.account.id = "koffi"
  expect(await phone.queue.list()).toEqual([])
})
