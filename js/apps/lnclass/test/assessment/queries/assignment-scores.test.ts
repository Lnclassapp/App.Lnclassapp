import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { AssignmentScores } from "#server/infrastructure/assessment/queries/assignment-scores.ts"
import { assignment, database, done, exerciseWith, gap, leave, queriesOf, session, student, treated, update } from "./support.ts"

database()
const OCT = (day: number, hour = 10): Date => new Date(Date.UTC(2026, 9, day, hour))

async function setup() {
  const classroom = await create("classrooms")
  const exercise = await exerciseWith()
  const given = await assignment(classroom.id, exercise.id)
  const essentialId = exercise.essential_id ?? 0
  const handIn = (studentId: number, score: number, at: Date, attributes = {}) =>
    treated(studentId, exercise.id, score, { classroom_assignment_id: given.id, completed_at: at, ...attributes })
  /** Une copie « À refaire » : rendue sans assez de réponses, donc sans note (UDR-0207). */
  const toRedo = (studentId: number, score: number, at: Date) =>
    done(studentId, exercise.id, score, { classroom_assignment_id: given.id, completed_at: at })
  const scores = (assignmentIds = [given.id]) => AssignmentScores.for({ classroomId: classroom.id, assignmentIds })
  return { classroom, exercise, given, essentialId, handIn, toRedo, scores }
}

describe("AssignmentScores", () => {
  it(
    "les scores dans l'ordre de fin, le premier essai et le meilleur",
    inRollback(async () => {
      const { classroom, given, handIn, scores } = await setup()
      const awa = await student(classroom.id)
      const third = await handIn(awa.id, 90, OCT(9))
      const first = await handIn(awa.id, 30, OCT(7))
      await handIn(awa.id, 60, OCT(8))

      expect(await scores()).toEqual(
        new Map([
          [
            given.id,
            [
              {
                studentId: awa.id,
                scores: [30, 60, 90],
                graded: [30, 60, 90],
                firstSessionId: first.id,
                best: 90,
                bestSessionId: third.id,
              },
            ],
          ],
        ]),
      )
    }),
  )

  it(
    "à score égal, la session la plus récente est la meilleure ; au même instant, la dernière créée",
    inRollback(async () => {
      const { classroom, given, handIn, scores } = await setup()
      const awa = await student(classroom.id)
      const first = await handIn(awa.id, 80, OCT(7))
      await handIn(awa.id, 50, OCT(8))
      const latest = await handIn(awa.id, 80, OCT(9))
      const twin = await student(classroom.id)
      const before = await handIn(twin.id, 70, OCT(9))
      const after = await handIn(twin.id, 70, OCT(9))

      const rows = new Map((await scores()).get(given.id)?.map((row) => [row.studentId, row]))
      expect(rows.get(awa.id)).toEqual({
        studentId: awa.id,
        scores: [80, 50, 80],
        graded: [80, 50, 80],
        firstSessionId: first.id,
        best: 80,
        bestSessionId: latest.id,
      })
      expect(rows.get(twin.id)).toEqual({
        studentId: twin.id,
        scores: [70, 70],
        graded: [70, 70],
        firstSessionId: before.id,
        best: 70,
        bestSessionId: after.id,
      })
    }),
  )

  it(
    "une remédiation sur le devoir compte ; ni un autre devoir, ni sans devoir, ni une session commencée",
    inRollback(async () => {
      const { classroom, exercise, given, essentialId, handIn, scores } = await setup()
      const awa = await student(classroom.id)
      const remediation = await handIn(awa.id, 100, OCT(9), { knowledge_gap_id: (await gap(awa.id, essentialId)).id })
      const elsewhere = await assignment((await create("classrooms")).id, exercise.id)
      await handIn(awa.id, 100, OCT(9), { classroom_assignment_id: elsewhere.id })
      await done(awa.id, exercise.id, 100)
      await session(awa.id, exercise.id, { classroom_assignment_id: given.id })

      expect(await scores()).toEqual(
        new Map([
          [
            given.id,
            [{ studentId: awa.id, scores: [100], graded: [100], firstSessionId: remediation.id, best: 100, bestSessionId: remediation.id }],
          ],
        ]),
      )
    }),
  )

  it(
    "25 % en standard puis 75 % en remédiation : les deux se lisent, la remédiation est le meilleur essai",
    inRollback(async () => {
      const { classroom, given, essentialId, handIn, scores } = await setup()
      const awa = await student(classroom.id)
      const first = await handIn(awa.id, 25, OCT(7))
      const remediation = await handIn(awa.id, 75, OCT(8), { knowledge_gap_id: (await gap(awa.id, essentialId)).id })

      expect((await scores()).get(given.id)).toEqual([
        { studentId: awa.id, scores: [25, 75], graded: [25, 75], firstSessionId: first.id, best: 75, bestSessionId: remediation.id },
      ])
    }),
  )

  it(
    "une copie « À refaire » n'est jamais la meilleure devant une copie notée, même moins forte ; seule, elle reste ouvrable",
    inRollback(async () => {
      const { classroom, given, handIn, toRedo, scores } = await setup()
      const [awa, yao] = [await student(classroom.id), await student(classroom.id)]
      const before = await toRedo(awa.id, 25, OCT(6))
      const graded = await handIn(awa.id, 0, OCT(7))
      await toRedo(awa.id, 25, OCT(8))
      const stronger = await toRedo(yao.id, 25, OCT(7))
      await toRedo(yao.id, 10, OCT(8))

      const rows = new Map((await scores()).get(given.id)?.map((row) => [row.studentId, row]))
      expect(rows.get(awa.id)).toMatchObject({
        scores: [25, 0, 25],
        graded: [0],
        firstSessionId: before.id,
        best: 0,
        bestSessionId: graded.id,
      })
      expect(rows.get(yao.id)).toMatchObject({ scores: [25, 10], graded: [], best: 25, bestSessionId: stronger.id })
    }),
  )

  it(
    "un élève parti ou anonymisé ne compte pas",
    inRollback(async () => {
      const { classroom, given, handIn, scores } = await setup()
      const [gone, anonymous, present] = [await student(classroom.id), await student(classroom.id), await student(classroom.id)]
      await handIn(gone.id, 90, OCT(9))
      await leave(gone.id)
      await handIn(anonymous.id, 90, OCT(9))
      await update("users", anonymous.id, { anonymized_at: new Date() })
      await handIn(present.id, 40, OCT(9))

      expect((await scores()).get(given.id)?.map((row) => row.studentId)).toEqual([present.id])
    }),
  )

  it(
    "un devoir que personne n'a fait est absent ; sans devoir, rien n'est lu",
    inRollback(async () => {
      const { classroom, essentialId, given, handIn, scores } = await setup()
      const nobody = await assignment(classroom.id, (await exerciseWith({ essential_id: essentialId })).id)
      await handIn((await student(classroom.id)).id, 70, OCT(9))

      expect([...(await scores([given.id, nobody.id])).keys()]).toEqual([given.id])
      const { result, statements } = await queriesOf(() => scores([]))
      expect([result.size, statements.length]).toEqual([0, 0])
    }),
  )

  it(
    "une seule requête, quel que soit le nombre de devoirs et d'élèves",
    inRollback(async () => {
      const { classroom, essentialId, given, handIn, scores } = await setup()
      await handIn((await student(classroom.id)).id, 70, OCT(9))
      expect((await queriesOf(() => scores())).statements).toHaveLength(1)

      const ids = [given.id]
      for (let index = 0; index < 3; index++)
        ids.push((await assignment(classroom.id, (await exerciseWith({ essential_id: essentialId })).id)).id)
      const students = [await student(classroom.id), await student(classroom.id)]
      for (const id of ids.slice(1))
        for (const { id: studentId } of students) await handIn(studentId, 50, OCT(8), { classroom_assignment_id: id })

      const { result, statements } = await queriesOf(() => scores(ids))
      expect(statements).toHaveLength(1)
      expect(ids.map((id) => result.get(id)?.length)).toEqual([1, 2, 2, 2])
    }),
  )

  it(
    "studentId : les seules copies de cet élève",
    inRollback(async () => {
      const { classroom, given, handIn } = await setup()
      const [awa, yao] = [await student(classroom.id), await student(classroom.id)]
      await handIn(awa.id, 70, OCT(9))
      await handIn(yao.id, 80, OCT(9))

      const rows = await AssignmentScores.for({ classroomId: classroom.id, assignmentIds: [given.id], studentId: yao.id })
      expect(rows.get(given.id)?.map((row) => row.scores)).toEqual([[80]])
    }),
  )
})
