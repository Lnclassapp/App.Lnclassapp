import type { ExercisePack } from "@lnclass/trial-contract"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { openExercise } from "../../src/store/exercise.ts"
import type { Runtime } from "../../src/store/runtime.ts"
import { AWA, blankPhone, fakeServer, openApp, packOf, until } from "../support.ts"

beforeEach(async () => {
  await blankPhone()
  vi.spyOn(console, "warn").mockImplementation(() => undefined)
})

async function setUp(pack: () => ExercisePack = packOf) {
  const server = fakeServer()
  server.pack = pack
  const { runtime } = openApp(server)
  await runtime.start()
  await runtime.signIn(AWA.contact, AWA.pin)
  return { server, runtime }
}
async function opened(runtime: Runtime) {
  const exercise = openExercise(runtime, "e")
  await exercise.load()
  return exercise
}
const ready = (exercise: Awaited<ReturnType<typeof opened>>) => {
  const state = exercise.state.get()
  if (state.status !== "ready") throw new Error(`pas prêt : ${JSON.stringify(state)}`)
  return state
}
const reply = { display_order: ["1"] }

describe("un exercice ouvert", () => {
  it("les réponses survivent à l'app tuée, sans réseau", async () => {
    const { server, runtime } = await setUp()
    const first = await opened(runtime)
    first.answer(7, reply)
    const { client_copy_id } = ready(first).draft
    await until(async () => (await opened(runtime)).state.get().status === "ready")
    server.down = true

    const again = openApp(server)
    await again.runtime.start()
    const state = ready(await opened(again.runtime))
    expect(state.draft.answers["7"]).toEqual(reply)
    expect(state.draft.client_copy_id).toBe(client_copy_id)
  })

  it("la copie rendue efface le brouillon : l'exercice repart à neuf", async () => {
    const { runtime } = await setUp()
    const first = await opened(runtime)
    first.answer(7, reply)
    const kept = await first.handIn()
    const { draft } = ready(await opened(runtime))
    expect(draft.answers["7"]).toBeUndefined()
    expect(draft.client_copy_id).not.toBe(kept.client_copy_id)
  })

  it("tuée entre « copie écrite » et « brouillon effacé » : la même copie n'est pas rendue deux fois", async () => {
    const { runtime } = await setUp()
    const first = await opened(runtime)
    first.answer(7, reply)
    const erase = vi.spyOn(IDBObjectStore.prototype, "delete").mockImplementation(() => {
      throw new Error("tuée")
    })
    const kept = await first.handIn()
    erase.mockRestore()
    const { draft } = ready(await opened(runtime))
    expect(draft.client_copy_id).not.toBe(kept.client_copy_id)
    expect(draft.answers["7"]).toBeUndefined()
  })

  it("nouveau paquet, mêmes questions : les réponses restent, la copie part avec le nouveau jeton", async () => {
    const { runtime } = await setUp()
    const first = await opened(runtime)
    const before = ready(first).pack.pack_token
    first.answer(7, reply)
    await first.load()
    const after = ready(first)
    expect(after.pack.pack_token).not.toBe(before)
    expect(after.draft.answers["7"]).toEqual(reply)
    expect((await first.handIn()).pack_token).toBe(after.pack.pack_token)
  })

  it("questions dans un autre ordre : la copie commencée garde l'ancien, encore accepté", async () => {
    let turned = false
    const { runtime } = await setUp(() => {
      const pack = packOf()
      return turned ? { ...pack, questions: pack.questions.map((one) => ({ ...one, display: [...one.display].reverse() })) } : pack
    })
    const first = await opened(runtime)
    first.answer(7, reply)
    const before = ready(first).pack.pack_token
    turned = true
    await first.load()
    expect(ready(first).pack.pack_token).toBe(before)
    expect(ready(first).restarted).toBe(false)
  })

  it("exercice corrigé par le professeur : on recommence, et l'écran le dit", async () => {
    let digest = "avant"
    const { runtime } = await setUp(() => packOf(0, { digest }))
    const first = await opened(runtime)
    first.answer(7, reply)
    digest = "après"
    await first.load()
    expect(ready(first)).toMatchObject({ restarted: true, draft: { digest: "après" } })
    expect(ready(first).draft.answers["7"]).toBeUndefined()
  })

  it("brouillon non gardé : l'écran le dit ; copie non gardée : elle n'est pas rendue", async () => {
    const { runtime } = await setUp()
    const first = await opened(runtime)
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new DOMException("plein", "QuotaExceededError")
    })
    first.answer(7, reply)
    await until(() => ready(first).unsaved)
    await expect(first.handIn()).rejects.toMatchObject({ reason: "full" })
    put.mockRestore()
    expect(ready(first).draft.answers["7"]).toEqual(reply)
    expect((await first.handIn()).answers["7"]).toEqual(reply)
  })

  it("jamais ouvert et sans réseau : l'écran dit pourquoi", async () => {
    const { server, runtime } = await setUp()
    server.down = true
    expect((await opened(runtime)).state.get()).toEqual({ status: "failed", reason: "network" })
  })
})
