import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { ComprehensionSummaryQuery } from "#server/infrastructure/assessment/queries/comprehension-summary-query.ts"
import {
  assignment,
  badge,
  DAY,
  database,
  done,
  exerciseWith,
  gap,
  join,
  leave,
  queriesOf,
  recordMedal,
  session,
  student,
  update,
} from "./support.ts"

database()
const NO_BADGE = { bronze: 0, silver: 0, gold: 0, diamond: 0 }
const daysAgo = (days: number): Date => new Date(Date.now() - days * DAY)

async function setup() {
  const classroom = await create("classrooms")
  const exercise = await exerciseWith()
  const given = await assignment(classroom.id, exercise.id)
  const essentialId = exercise.essential_id ?? 0
  const handIn = async (studentId: number, score: number, attributes: Parameters<typeof done>[3] = {}, exerciseId = exercise.id) =>
    recordMedal(await done(studentId, exerciseId, score, { classroom_assignment_id: given.id, ...attributes }))
  const pupils = async (...scores: number[]) => {
    for (const score of scores) await handIn((await student(classroom.id)).id, score)
  }
  const summaries = (assignmentIds = [given.id]) => ComprehensionSummaryQuery.for({ classroomId: classroom.id, assignmentIds })
  const summary = async () => (await summaries()).get(given.id)
  return { classroom, exercise, given, essentialId, handIn, pupils, summaries, summary }
}

describe("ComprehensionSummaryQuery", () => {
  it(
    "PRD : les meilleurs scores 100, 85, 72, 65, 40 et 30, une médaille par palier, un rond « acquis »",
    inRollback(async () => {
      const { classroom, handIn, pupils, summary } = await setup()
      await pupils(100, 65, 40, 30)
      const [awa, yao] = [await student(classroom.id), await student(classroom.id)]
      await handIn(awa.id, 40, { completed_at: daysAgo(2) })
      await handIn(awa.id, 85, { completed_at: daysAgo(1) })
      await handIn(yao.id, 72, { completed_at: daysAgo(2) })
      await handIn(yao.id, 30, { completed_at: daysAgo(1) })
      await student(classroom.id)

      expect(await summary()).toEqual({ category: "acquired", badgeCounts: { bronze: 3, silver: 1, gold: 1, diamond: 1 } })
    }),
  )

  it(
    "20 % avec un Bronze enregistré compte en Bronze ; 90 % sans médaille ne compte nulle part",
    inRollback(async () => {
      const { classroom, exercise, given, summary } = await setup()
      const copy = async (score: number) =>
        done((await student(classroom.id)).id, exercise.id, score, { classroom_assignment_id: given.id })
      await badge(await copy(20), "bronze")
      await copy(90)

      expect((await summary())?.badgeCounts).toEqual({ ...NO_BADGE, bronze: 1 })
    }),
  )

  it(
    "sous 5 élèves, rond gris, médailles comptées ; à 5, la dominante, la plus fragile à égalité",
    inRollback(async () => {
      const { pupils, summary } = await setup()
      await pupils(45, 30, 60, 55)
      expect(await summary()).toEqual({ category: null, badgeCounts: { ...NO_BADGE, bronze: 4 } })

      await pupils(90)
      expect(await summary()).toEqual({ category: "struggling", badgeCounts: { ...NO_BADGE, bronze: 4, gold: 1 } })
    }),
  )

  it(
    "un devoir que personne n'a fait : rond gris et quatre paliers vides ; sans devoir, rien",
    inRollback(async () => {
      const { classroom, given, essentialId, pupils, summaries } = await setup()
      const nobody = await assignment(classroom.id, (await exerciseWith({ essential_id: essentialId })).id)
      await pupils(70)

      const result = await summaries([given.id, nobody.id])
      expect([...result.keys()]).toEqual([given.id, nobody.id])
      expect(result.get(nobody.id)).toEqual({ category: null, badgeCounts: NO_BADGE })
      expect(await summaries([])).toEqual(new Map())
    }),
  )

  it(
    "une remédiation compte ; ni une autre classe, ni un autre devoir, ni une session commencée, ni un élève parti ou anonymisé",
    inRollback(async () => {
      const { classroom, exercise, given, essentialId, handIn, pupils, summary } = await setup()
      const [awa, gone, anonymous] = [await student(classroom.id), await student(classroom.id), await student(classroom.id)]
      await handIn(awa.id, 100, { knowledge_gap_id: (await gap(awa.id, essentialId)).id })
      await handIn(awa.id, 100, { classroom_assignment_id: (await assignment((await create("classrooms")).id, exercise.id)).id })
      const sibling = await exerciseWith({ essential_id: essentialId })
      await handIn(awa.id, 100, { classroom_assignment_id: (await assignment(classroom.id, sibling.id)).id }, sibling.id)
      await session(awa.id, exercise.id, { classroom_assignment_id: given.id })
      await handIn(gone.id, 100)
      await leave(gone.id)
      await handIn(anonymous.id, 100)
      await update("users", anonymous.id, { anonymized_at: new Date() })
      await pupils(55)

      expect(await summary()).toEqual({ category: null, badgeCounts: { ...NO_BADGE, bronze: 1, diamond: 1 } })
    }),
  )

  it(
    "25 % puis 75 % en remédiation : son meilleur score est 75, le rond lit « Acquis »",
    inRollback(async () => {
      const { classroom, essentialId, handIn, pupils, summary } = await setup()
      const awa = await student(classroom.id)
      await handIn(awa.id, 25, { completed_at: daysAgo(2) })
      await handIn(awa.id, 75, { completed_at: daysAgo(1), knowledge_gap_id: (await gap(awa.id, essentialId)).id })
      await pupils(80, 80, 30, 30)

      expect(await summary()).toEqual({ category: "acquired", badgeCounts: { ...NO_BADGE, bronze: 2, silver: 1, gold: 2 } })
    }),
  )

  it(
    "un élève de deux classes : sa session du devoir de l'autre classe compte là-bas, pas ici",
    inRollback(async () => {
      const { classroom, exercise, handIn, pupils, summary } = await setup()
      const twice = await student(classroom.id)
      const other = await create("classrooms")
      await join(other.id, twice.id)
      const elsewhere = await assignment(other.id, exercise.id)
      await pupils(90, 90, 90, 90)
      await handIn(twice.id, 55)
      await handIn(twice.id, 100, { classroom_assignment_id: elsewhere.id })

      expect(await summary()).toEqual({ category: "acquired", badgeCounts: { ...NO_BADGE, gold: 4 } })
      const there = await ComprehensionSummaryQuery.for({ classroomId: other.id, assignmentIds: [elsewhere.id] })
      expect(there.get(elsewhere.id)).toEqual({ category: null, badgeCounts: { ...NO_BADGE, diamond: 1 } })
    }),
  )

  it(
    "trois requêtes, quel que soit le nombre de devoirs",
    inRollback(async () => {
      const { classroom, essentialId, given, handIn, pupils, summaries } = await setup()
      await pupils(70)
      expect((await queriesOf(() => summaries())).statements.length).toBeLessThanOrEqual(3)

      const ids = [given.id]
      for (let index = 0; index < 3; index++) {
        const exercise = await exerciseWith({ essential_id: essentialId })
        const { id } = await assignment(classroom.id, exercise.id)
        await handIn((await student(classroom.id)).id, 80, { classroom_assignment_id: id }, exercise.id)
        ids.push(id)
      }
      expect((await queriesOf(() => summaries(ids))).statements.length).toBeLessThanOrEqual(3)
    }),
  )
})
