import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { UserInterview } from "@lnclass/domain/analytics/entities/user-interview"
import type { Result } from "@lnclass/domain/shared/result"
import { afterAll, beforeAll, expect, test } from "vitest"
import { UserInterviewRepository } from "#server/infrastructure/analytics/repositories/user-interview-repository.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const AT = new Date("2026-12-10T14:05:00Z")
const later = (seconds: number) => new Date(AT.getTime() + seconds * 1000)
const repository = new UserInterviewRepository()
const written = (result: Result<UserInterview>): UserInterview => {
  if (!result.ok) throw new Error(result.code)
  return result.value
}
const existing = (interview: UserInterview | null): UserInterview => {
  if (interview === null) throw new Error("écriture perdue")
  return interview
}
type Context = { userId: number; by: number; fresh: UserInterview }
const inContext = (body: (context: Context) => Promise<void>) =>
  inRollback(async () => {
    const userId = (await create("users")).id
    const by = (await create("users", { role: "team" })).id
    await body({ userId, by, fresh: new UserInterview({ userId }) })
  })
const notes = (from: UserInterview, text: string, seconds: number, by: number) => written(from.writeNotes(text, { at: later(seconds), by }))

test(
  "crée puis met à jour la seule ligne de l'utilisateur ; null sans suivi",
  inContext(async ({ userId, by, fresh }) => {
    expect(await repository.find({ userId })).toBeNull()
    const saved = existing(await repository.save({ interview: fresh.contact({ at: AT, by }) }))
    expect(saved).toMatchObject({ state: "contacted", updatedById: by })

    await repository.save({ interview: notes(saved.interview({ at: later(3600), by }), "Très bien", 3600, by) })
    expect(await db().selectFrom("analytics_user_interviews").select("user_id").execute()).toEqual([{ user_id: userId }])
    const found = await repository.find({ userId })
    expect(found).toBeInstanceOf(UserInterview)
    expect(found).toMatchObject({ state: "interviewed", notes: "Très bien", contactedAt: AT, interviewedAt: later(3600) })
  }),
)

test(
  "une entité périmée qui n'a que des notes garde le suivi déjà écrit",
  inContext(async ({ userId, by, fresh }) => {
    await repository.save({ interview: fresh.contact({ at: AT, by }) })
    await repository.save({ interview: notes(fresh, "Rappeler", 60, by) })
    expect(await repository.find({ userId })).toMatchObject({ contactedAt: AT, notes: "Rappeler", updatedAt: later(60) })
  }),
)

test(
  "deux écritures d'une même lecture : la seconde est refusée et les premières notes restent",
  inContext(async ({ userId, by, fresh }) => {
    const base = existing(await repository.save({ interview: fresh.contact({ at: AT, by }) }))
    const save = (text: string, seconds: number) =>
      repository.save({ interview: notes(base, text, seconds, by), expectedUpdatedAt: base.updatedAt })
    expect(await save("Première version", 60)).toMatchObject({ notes: "Première version" })
    expect(await save("Seconde version", 120)).toBeNull()
    expect(await repository.find({ userId })).toMatchObject({ notes: "Première version" })
  }),
)

test(
  "une version écrite par Rails, à la microseconde, se retrouve à la milliseconde",
  inContext(async ({ userId, by, fresh }) => {
    await repository.save({ interview: fresh.contact({ at: AT, by }) })
    await db()
      .updateTable("analytics_user_interviews")
      .set({ updated_at: "2026-12-10T14:05:00.123456Z" as never })
      .execute()
    const read = existing(await repository.find({ userId }))
    expect(await repository.save({ interview: notes(read, "x", 60, by), expectedUpdatedAt: read.updatedAt })).toMatchObject({ notes: "x" })
  }),
)

test(
  "une écriture qui n'attend aucune ligne est refusée s'il y en a une",
  inContext(async ({ by, fresh }) => {
    const first = fresh.contact({ at: AT, by })
    expect(await repository.save({ interview: first, expectedUpdatedAt: null })).toBeInstanceOf(UserInterview)
    expect(await repository.save({ interview: notes(first, "x", 1, by), expectedUpdatedAt: null })).toBeNull()
  }),
)

test(
  "écrire sans notes les garde, écrire un texte vide les efface",
  inContext(async ({ userId, by, fresh }) => {
    await repository.save({ interview: notes(fresh, "avant", 0, by) })
    await repository.save({ interview: fresh.contact({ at: later(60), by }) })
    expect(await repository.find({ userId })).toMatchObject({ notes: "avant" })
    await repository.save({ interview: notes(fresh, "", 120, by) })
    expect(await repository.find({ userId })).toMatchObject({ notes: "" })
  }),
)
