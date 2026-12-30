import { afterAll, beforeAll, expect, test } from "vitest"
import { afterCommit, databaseTransaction, db, jsonb, transaction } from "../src/index.ts"
import { create, inRollback, useTestDatabase } from "../src/testing/index.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
}, 60_000)
afterAll(() => drop())

const names = async () => (await db().selectFrom("levels").select("name").orderBy("id").execute()).map((row) => row.name)

test(
  "une transaction imbriquée annule tout avec celle qui l'entoure",
  inRollback(async () => {
    const boom = transaction(async () => {
      await create("levels", { name: "a" })
      await transaction(async () => {
        await create("levels", { name: "b" })
        throw new Error("stop")
      })
    })
    await expect(boom).rejects.toThrow("stop")
    expect(await names()).toEqual([])
  }),
)

test(
  "attempt n'annule que son bloc et nomme la collision",
  inRollback(async () => {
    const result = await transaction(async () => {
      await create("levels", { name: "a", position: 70 })
      return databaseTransaction.attemptWithCause(() => create("levels", { name: "b", position: 70 }))
    })
    expect(result).toMatchObject({
      ok: false,
      code: "conflict",
      errors: { cause: ["collision"], constraint: ["index_levels_on_position"], exception: ["ActiveRecord::RecordNotUnique"] },
    })
    expect(await names()).toEqual(["a"])
  }),
)

test("afterCommit attend la validation, et ne joue pas après une annulation", async () => {
  const seen: string[] = []
  await transaction(async () => {
    await afterCommit(() => void seen.push("validé"))
    seen.push("dedans")
  })
  await transaction(async () => {
    await afterCommit(() => void seen.push("jamais"))
    throw new Error("stop")
  }).catch(() => seen.push("annulé"))
  expect(seen).toEqual(["dedans", "validé", "annulé"])
})

test(
  "dates en UTC, date en texte, identifiant et décimal en nombre, jsonb relu tel quel",
  inRollback(async () => {
    const at = new Date("2026-07-01T23:30:15.123Z")
    const session = await create("study_room_sessions", {
      starts_at: at,
      ends_at: new Date("2026-07-02T01:00:00Z"),
      custom_questions: jsonb([{ key: "é" }]),
    })
    const grade = await create("study_room_grades", { study_room_session_id: session.id, mark: 12.25 })
    const holiday = await create("school_holidays", { starts_on: "2026-12-20", ends_on: "2027-01-04" })
    expect(session).toMatchObject({ starts_at: at, custom_questions: [{ key: "é" }] })
    expect([typeof session.id, grade.mark, holiday.starts_on]).toEqual(["number", 12.25, "2026-12-20"])
  }),
)

test.fails("un test qui fabrique inRollback(…) sans l'appeler échoue au lieu de passer à vide", () =>
  inRollback(async () => {
    expect(true).toBe(false)
  }))

test("inRollback(…)() appelé dans le test : ce qu'il lève fait échouer le test", async () => {
  const call = inRollback(async () => {
    throw new Error("vu")
  })
  await expect(call()).rejects.toThrow("vu")
})
