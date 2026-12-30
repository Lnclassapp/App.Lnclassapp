import { closeDatabase, configureDatabase, db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import type { Badge } from "@lnclass/domain/assessment/entities/badge"
import { KnowledgeGap } from "@lnclass/domain/assessment/entities/knowledge-gap"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { BadgeRepository } from "#server/infrastructure/assessment/repositories/badge-repository.ts"
import { EssentialReadRepository, isOutage } from "#server/infrastructure/assessment/repositories/essential-read-repository.ts"
import { KnowledgeGapRepository } from "#server/infrastructure/assessment/repositories/knowledge-gap-repository.ts"
import { OfflinePackDeliveryRepository } from "#server/infrastructure/assessment/repositories/offline-pack-delivery-repository.ts"
import { PendingAssignmentRepository } from "#server/infrastructure/assessment/repositories/pending-assignment-repository.ts"
import { count, exerciseWith, one, publishedEssential, sessionRow } from "./support.ts"

let database: { url: string; drop: () => Promise<void> }
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

const AT = new Date("2026-09-25T10:00:00Z")
const HOUR = 3_600_000
const plus = (hours: number) => new Date(AT.getTime() + hours * HOUR)

describe("BadgeRepository", () => {
  const repository = new BadgeRepository()

  test(
    "pose puis remplace le badge d'un élève sur un exercice, une seule ligne ; aucun badge : null",
    inRollback(async () => {
      const pair = { studentId: (await create("users")).id, exerciseId: (await exerciseWith()).id }
      const session = () => sessionRow({ student_id: pair.studentId, exercise_id: pair.exerciseId, status: "completed" })
      const [first, second] = [await session(), await session()]
      expect(await repository.find(pair)).toBeNull()

      const bronze: Badge = { ...pair, sessionId: first.id, level: "bronze", awardedAt: AT }
      expect(await repository.upsert({ badge: bronze })).toEqual(bronze)
      const diamond: Badge = { ...pair, sessionId: second.id, level: "diamond", awardedAt: plus(1) }
      await repository.upsert({ badge: diamond })

      const found = await repository.find(pair)
      expect(found).toEqual(diamond)
      expect(await count("exercise_badges", { student_id: pair.studentId })).toBe(1)
    }),
  )

  test(
    "comme en Rails, un badge inchangé garde son updated_at, un badge changé l'avance",
    inRollback(async () => {
      const pair = { studentId: (await create("users")).id, exerciseId: (await exerciseWith()).id }
      const session = await sessionRow({ student_id: pair.studentId, exercise_id: pair.exerciseId, status: "completed" })
      const badge: Badge = { ...pair, sessionId: session.id, level: "bronze", awardedAt: AT }
      await repository.upsert({ badge })
      await db().updateTable("exercise_badges").set({ updated_at: AT }).execute()
      const updatedAt = async () => (await db().selectFrom("exercise_badges").select("updated_at").executeTakeFirstOrThrow()).updated_at

      await repository.upsert({ badge })
      expect(await updatedAt()).toEqual(AT)
      await repository.upsert({ badge: { ...badge, level: "gold" } })
      expect((await updatedAt()).getTime()).toBeGreaterThan(AT.getTime())
    }),
  )
})

describe("EssentialReadRepository", () => {
  const repository = new EssentialReadRepository()
  const reads = () => db().selectFrom("essential_reads").select(["first_read_at", "last_read_at", "created_at", "updated_at"]).execute()

  test(
    "CA-12 : trois ouvertures laissent une ligne ; la première date reste, la dernière avance et ne recule jamais",
    inRollback(async () => {
      const pair = { studentId: (await create("users")).id, essentialId: (await publishedEssential()).id }

      expect(await repository.record({ ...pair, at: AT })).toBe(true)
      for (const hours of [24, 57, 56]) await repository.record({ ...pair, at: plus(hours) })

      expect(await reads()).toEqual([{ first_read_at: AT, last_read_at: plus(57), created_at: AT, updated_at: plus(57) }])
    }),
  )

  test(
    "deux élèves ou deux fiches : des lignes séparées",
    inRollback(async () => {
      const [student, other] = [await create("users"), await create("users")]
      const [first, second] = [await publishedEssential(), await publishedEssential()]
      await repository.record({ studentId: student.id, essentialId: first.id, at: AT })
      await repository.record({ studentId: student.id, essentialId: second.id, at: AT })
      await repository.record({ studentId: other.id, essentialId: first.id, at: AT })

      expect(await reads()).toHaveLength(3)
    }),
  )

  test("isOutage : une fiche supprimée entre-temps ou une base injoignable, jamais une requête fausse", async () => {
    const failure = (work: Promise<unknown>) => work.then(() => null).catch((error: unknown) => error)
    expect(isOutage(await failure(repository.record({ studentId: 0, essentialId: 0, at: AT })))).toBe(true)
    expect(isOutage(await failure(repository.record({ studentId: Number.NaN, essentialId: 0, at: AT })))).toBe(false)

    await closeDatabase()
    configureDatabase("postgresql://127.0.0.1:1/aucune")
    const unreachable = await failure(repository.record({ studentId: 1, essentialId: 1, at: AT }))
    await closeDatabase()
    configureDatabase(database.url, { max: 5 })
    expect(isOutage(unreachable)).toBe(true)
    expect(isOutage(null)).toBe(false)
  })
})

describe("KnowledgeGapRepository", () => {
  const repository = new KnowledgeGapRepository()

  async function setup() {
    const student = await create("users")
    const exercise = await exerciseWith()
    const session = () => sessionRow({ student_id: student.id, exercise_id: exercise.id, status: "completed", score_percent: 30 })
    const pair = { studentId: student.id, essentialId: exercise.essential_id as number }
    const sourceSessionId = (await session()).id
    return { pair, session, open: () => repository.open({ ...pair, sourceSessionId, at: AT }) }
  }

  test(
    "ouvre une lacune en attente et la retrouve ; une seconde ouverture renvoie la même",
    inRollback(async () => {
      const { pair, open } = await setup()
      const gap = await open()

      expect(gap).toBeInstanceOf(KnowledgeGap)
      expect([gap.status, gap.failedSessionsCount, gap.isPending]).toEqual(["pending", 1, true])
      expect((await one("knowledge_gaps", gap.id)).public_id).toHaveLength(14)
      expect(await repository.pendingFor(pair)).toEqual(gap)
      expect(await repository.find({ id: gap.id })).toEqual(gap)
      expect(await repository.find({ id: 0 })).toBeNull()
      expect(await repository.pendingFor({ ...pair, essentialId: null })).toBeNull()
      expect((await open()).id).toBe(gap.id)
      expect(await count("knowledge_gaps", { student_id: pair.studentId })).toBe(1)
    }),
  )

  test(
    "compte les échecs, puis résout la lacune une seule fois",
    inRollback(async () => {
      const { pair, open, session } = await setup()
      const { id } = await open()
      const remediation = await session()

      expect(await repository.increment({ id })).toBe(true)
      expect((await repository.find({ id }))?.failedSessionsCount).toBe(2)
      expect(await repository.resolve({ id, status: "remediated", sessionId: remediation.id, at: AT })).toBe(true)
      await repository.resolve({ id, status: "self_corrected", sessionId: remediation.id, at: plus(1) })

      expect(await one("knowledge_gaps", id)).toMatchObject({
        status: "remediated",
        resolved_by_session_id: remediation.id,
        resolved_at: AT,
      })
      expect(await repository.pendingFor(pair)).toBeNull()
    }),
  )
})

describe("OfflinePackDeliveryRepository", () => {
  const repository = new OfflinePackDeliveryRepository()

  test.each([
    { title: "la première remise crée la ligne, première et dernière à la même heure", at: [0], expected: [0, 0] },
    { title: "une seconde remise avance la dernière et garde la première", at: [0, 24], expected: [0, 24] },
    { title: "une remise plus ancienne reçue en retard devient la première, la dernière ne recule pas", at: [0, -1], expected: [-1, 0] },
  ])("$title", ({ at, expected }) =>
    inRollback(async () => {
      const pair = { studentId: (await create("users")).id, exerciseId: (await exerciseWith()).id }
      for (const hours of at) await repository.record({ ...pair, at: plus(hours) })

      const rows = await db().selectFrom("offline_pack_deliveries").select(["first_delivered_at", "last_delivered_at"]).execute()
      expect(rows.map((row) => [row.first_delivered_at, row.last_delivered_at])).toEqual([expected.map(plus)])
      expect(await repository.firstDeliveredAt(pair)).toEqual(plus(expected[0] as number))
    })(),
  )

  test(
    "sans remise, la première est null ; un autre élève ou exercice n'est pas touché",
    inRollback(async () => {
      const [exercise, other] = [await exerciseWith(), await exerciseWith()]
      const studentId = (await create("users")).id
      await repository.record({ studentId, exerciseId: exercise.id, at: AT })

      expect(await repository.firstDeliveredAt({ studentId, exerciseId: other.id })).toBeNull()
    }),
  )
})

describe("PendingAssignmentRepository", () => {
  const repository = new PendingAssignmentRepository()

  async function setup() {
    const exercise = await exerciseWith({}, 1)
    const [classroom, student] = [await create("classrooms"), await create("users")]
    await create("classroom_students", { classroom_id: classroom.id, student_id: student.id, primary: true, left_at: null })
    const assign = (attributes: { assignable_id?: number; classroom_id?: number; status?: string; archived_at?: Date } = {}) =>
      create("classroom_assignments", {
        assignable_type: "Exercise",
        assignable_id: exercise.id,
        classroom_id: classroom.id,
        status: "active",
        ...attributes,
      })
    const pending = async (exercises = [exercise.public_id], studentId = student.id) => [
      ...(await repository.pendingExercisePublicIds({ studentId, exercisePublicIds: exercises })),
    ]
    return { exercise, classroom, student, assign, pending }
  }

  test(
    "un exercice assigné à la classe de l'élève et pas rendu est à rendre ; aucun, ou un autre exercice : rien",
    inRollback(async () => {
      const { exercise, assign, pending } = await setup()
      const other = await exerciseWith({}, 1)
      await assign({ assignable_id: other.id })
      expect(await pending([])).toEqual([])
      expect(await pending()).toEqual([])
      expect(await pending([exercise.public_id, other.public_id])).toEqual([other.public_id])

      await assign()
      expect(await pending()).toEqual([exercise.public_id])
    }),
  )

  test(
    "une copie terminée rattachée à l'assignation la rend ; une copie d'entraînement, non",
    inRollback(async () => {
      const { exercise, student, assign, pending } = await setup()
      const assignment = await assign()
      const copy = { student_id: student.id, exercise_id: exercise.id, status: "completed" }
      await sessionRow(copy)
      expect(await pending()).toEqual([exercise.public_id])

      await sessionRow({ ...copy, classroom_assignment_id: assignment.id })
      expect(await pending()).toEqual([])
    }),
  )

  test(
    "une assignation archivée, d'une autre classe, d'une classe archivée, ou la classe quittée : rien à rendre",
    inRollback(async () => {
      const { exercise, classroom, student, assign, pending } = await setup()
      await assign({ status: "archived", archived_at: AT })
      await assign({ classroom_id: (await create("classrooms")).id })
      expect(await pending()).toEqual([])
      expect(await pending([exercise.public_id], (await create("users")).id)).toEqual([])

      await assign()
      expect(await pending()).toEqual([exercise.public_id])
      await db().updateTable("classrooms").set({ status: "archived", archived_at: AT }).where("id", "=", classroom.id).execute()
      expect(await pending()).toEqual([])
      await db().updateTable("classrooms").set({ status: "active", archived_at: null }).where("id", "=", classroom.id).execute()
      await db().updateTable("classroom_students").set({ left_at: AT }).where("student_id", "=", student.id).execute()
      expect(await pending()).toEqual([])
    }),
  )
})
