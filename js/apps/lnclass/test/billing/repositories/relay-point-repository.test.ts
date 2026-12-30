import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { RelayPoint } from "@lnclass/domain/billing/entities/relay-point"
import type { Result } from "@lnclass/domain/shared/result"
import { afterAll, beforeAll, expect, onTestFinished, test, vi } from "vitest"
import { RelayPointRepository } from "#server/infrastructure/billing/repositories/relay-point-repository.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const repository = new RelayPointRepository()
const point = (attributes: Partial<ConstructorParameters<typeof RelayPoint>[0]> = {}) =>
  new RelayPoint({ name: "Boutique Kouassi", location: "Gare", phone: "05 01 02 03 04", ...attributes })
const saved = (result: Result<RelayPoint>): RelayPoint => {
  if (!result.ok) throw new Error(`refus : ${result.code}`)
  return result.value
}
const setup = async () => ({
  school: await create("schools", { name: "Collège Saint Michel" }),
  other: await create("schools", { name: "Lycée Moderne" }),
  awa: saved(await repository.save({ relayPoint: point({ name: "Boutique Awa" }), schoolIds: [] })),
})
const changed = (from: RelayPoint, changes: Partial<ConstructorParameters<typeof RelayPoint>[0]>) =>
  new RelayPoint({
    id: from.id,
    publicId: from.publicId,
    name: from.name,
    location: from.location,
    phone: from.phone,
    active: from.active,
    schoolIds: from.schoolIds,
    ...changes,
  })

test(
  "crée un point relais avec ses écoles connues, puis le retrouve par son identifiant public",
  inRollback(async () => {
    const { school, other } = await setup()
    const created = saved(await repository.save({ relayPoint: point(), schoolIds: [other.id, school.id, 0] }))
    expect(created.schoolIds).toEqual([school.id, other.id].sort((a, b) => a - b))
    expect(created.publicId).toHaveLength(14)
    expect(await repository.find({ publicId: created.publicId ?? "" })).toEqual(created)
    expect(await repository.find({ publicId: "Inconnu" })).toBeNull()
  }),
)

test(
  "met à jour et remplace les écoles sans doublon ; une paire gardée garde sa ligne",
  inRollback(async () => {
    const { school, other, awa } = await setup()
    const pairs = () => db().selectFrom("billing_relay_point_schools").selectAll().orderBy("id").execute()
    await repository.save({ relayPoint: awa, schoolIds: [school.id] })
    const [first] = await pairs()
    const updated = saved(
      await repository.save({ relayPoint: changed(awa, { name: "Awa 2", active: false }), schoolIds: [school.id, other.id] }),
    )
    expect((await pairs())[0]).toEqual(first)
    const again = saved(await repository.save({ relayPoint: updated, schoolIds: [other.id] }))
    expect(again).toMatchObject({ id: awa.id, publicId: awa.publicId, name: "Awa 2", active: false, schoolIds: [other.id] })
  }),
)

test(
  "sans changement, updated_at ne bouge pas",
  inRollback(async () => {
    const { awa } = await setup()
    const old = new Date("2026-01-01T00:00:00Z")
    await db().updateTable("billing_relay_points").set({ updated_at: old }).execute()
    const updatedAt = async () => (await db().selectFrom("billing_relay_points").select("updated_at").executeTakeFirstOrThrow()).updated_at
    await repository.save({ relayPoint: awa, schoolIds: [] })
    expect(await updatedAt()).toEqual(old)
    await repository.save({ relayPoint: changed(awa, { phone: "01" }), schoolIds: [] })
    expect(await updatedAt()).not.toEqual(old)
  }),
)

test(
  "une écriture refusée par la base rend conflict, est signalée, et la transaction reste utilisable",
  inRollback(async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const report = vi.fn()
    errorReporter.subscribe({ report })
    onTestFinished(() => void vi.restoreAllMocks())
    expect(await repository.save({ relayPoint: point({ name: "x".repeat(81) }), schoolIds: [] })).toEqual({
      ok: false,
      code: "conflict",
      errors: { base: ["write_failed"] },
    })
    expect(report.mock.calls).toEqual([
      [expect.objectContaining({ code: "22001" }), expect.objectContaining({ handled: true, context: { relay_point_public_id: null } })],
    ])
    expect(await repository.list()).toEqual([])
  }),
)

test(
  "liste par nom ; forSchool ne rend que les points relais actifs de l'école, avec elle seule",
  inRollback(async () => {
    const { school, other, awa } = await setup()
    await repository.save({ relayPoint: awa, schoolIds: [school.id, other.id] })
    await repository.save({ relayPoint: point({ name: "Annexe", active: false }), schoolIds: [school.id] })
    expect((await repository.list()).map((item) => [item.name, item.active])).toEqual([
      ["Annexe", false],
      ["Boutique Awa", true],
    ])
    expect((await repository.forSchool({ schoolId: school.id })).map((item) => [item.name, item.schoolIds])).toEqual([
      ["Boutique Awa", [school.id]],
    ])
    expect(await repository.forSchool({ schoolId: 0 })).toEqual([])
  }),
)

test(
  "lots du plus récent au plus ancien, écoles actives à cocher et noms d'écoles",
  inRollback(async () => {
    const { school, other, awa } = await setup()
    const relay_point_id = Number(awa.id)
    const older = await create("billing_card_batches", { relay_point_id, created_at: new Date("2026-11-09T00:00:00Z") })
    const newer = await create("billing_card_batches", { relay_point_id, created_at: new Date("2026-11-10T00:00:00Z") })
    await create("billing_card_batches")
    const batches = await repository.batchesOf({ relayPointId: relay_point_id })
    expect(batches.map((batch) => batch.publicId)).toEqual([newer.public_id, older.public_id])
    expect(batches[0]).toMatchObject({ relayPointId: relay_point_id, quantity: newer.quantity, cards: [] })

    const closed = await create("schools", { name: "Fermée", status: "inactive" })
    const drena = await db().selectFrom("drenas").where("id", "=", school.drena_id).select("name").executeTakeFirstOrThrow()
    const choices = await repository.schoolChoices()
    expect(choices[0]).toEqual({ label: `Collège Saint Michel (${drena.name})`, id: school.id, publicId: school.public_id })
    expect(choices.map(({ id }) => id)).not.toContain(closed.id)
    expect(await repository.schoolIds({ publicIds: [other.public_id, "Inconnue", school.public_id] })).toEqual([school.id, other.id])
    expect(await repository.schoolIds({ publicIds: [] })).toEqual([])
    expect([...(await repository.schoolNames({ schoolIds: [other.id, school.id] }))]).toEqual([
      [school.id, "Collège Saint Michel"],
      [other.id, "Lycée Moderne"],
    ])
    expect(await repository.schoolNames({ schoolIds: [] })).toEqual(new Map())
  }),
)

test(
  "l'école d'un élève est celle de sa classe principale active, sinon null",
  inRollback(async () => {
    const { school } = await setup()
    const classroom = await create("classrooms", { school_id: school.id })
    const { student_id } = await create("classroom_students", { classroom_id: classroom.id, primary: true })
    const schoolId = () => repository.schoolIdOfStudent({ studentId: student_id })
    expect(await schoolId()).toBe(school.id)
    expect(await repository.schoolIdOfStudent({ studentId: (await create("users")).id })).toBeNull()

    await db().updateTable("classrooms").set({ status: "archived", archived_at: new Date() }).where("id", "=", classroom.id).execute()
    expect(await schoolId()).toBeNull()
    await db().updateTable("classrooms").set({ status: "active", archived_at: null }).where("id", "=", classroom.id).execute()
    expect(await schoolId()).toBe(school.id)
    await db().updateTable("classroom_students").set({ left_at: new Date() }).execute()
    expect(await schoolId()).toBeNull()
  }),
)
