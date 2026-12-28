import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Grading } from "@lnclass/domain/assessment/entities/grading"
import { describe, expect, it } from "vitest"
import { Medals } from "#server/infrastructure/assessment/queries/medals.ts"
import {
  assignment,
  attempt,
  badge,
  database,
  done,
  exerciseWith,
  join,
  kindQuestion,
  leave,
  queriesOf,
  session,
  student,
  treated,
  update,
} from "./support.ts"

database()

async function setup() {
  const school = await create("schools")
  const [classA, classB] = [await create("classrooms", { school_id: school.id }), await create("classrooms", { school_id: school.id })]
  const exercise = await exerciseWith()
  const [inA, inB] = [await assignment(classA.id, exercise.id), await assignment(classB.id, exercise.id)]
  const awa = await student(classA.id)
  await join(classB.id, awa.id)
  return { school, classA, classB, exercise, inA, inB, awa }
}
const one = <T>(key: number, value: T): Map<number, T> => new Map([[key, value]])

/** Les trois lectures de la médaille de l'élève : par devoir, dans la classe A, dans l'établissement. */
async function threeReads({ school, classA, inA, awa }: Awaited<ReturnType<typeof setup>>) {
  return [
    await Medals.byAssignment({ assignmentIds: [inA.id] }),
    await Medals.byClassroom({ classroomIds: [classA.id] }),
    await Medals.byStudentInSchool({ schoolId: school.id, studentIds: [awa.id] }),
  ]
}

describe("Medals", () => {
  it(
    "un Or gagné par le devoir de la classe B ne se lit pas depuis A ; une session libre, depuis aucun devoir",
    inRollback(async () => {
      const { exercise, inA, inB, awa } = await setup()
      const copy = await done(awa.id, exercise.id, 100, { classroom_assignment_id: inB.id })
      const { id } = await badge(copy, "gold")
      expect(await Medals.byAssignment({ assignmentIds: [inA.id] })).toEqual(new Map())
      expect(await Medals.byAssignment({ assignmentIds: [inB.id] })).toEqual(one(inB.id, one(awa.id, "gold")))

      const solo = await done(awa.id, exercise.id, 100)
      await update("exercise_badges", id, { exercise_session_id: solo.id })
      expect(await Medals.byAssignment({ assignmentIds: [inA.id, inB.id] })).toEqual(new Map())
    }),
  )

  it(
    "une médaille montée hors du devoir ne cache pas celle de sa copie traitée",
    inRollback(async () => {
      const base = await setup()
      const { classA, exercise, inA, awa } = base
      await treated(awa.id, exercise.id, 72, { classroom_assignment_id: inA.id })
      await badge(await done(awa.id, exercise.id, 100), "diamond")

      expect(await threeReads(base)).toEqual([
        one(inA.id, one(awa.id, "silver")),
        one(classA.id, one(awa.id, { silver: 1 })),
        one(awa.id, { silver: 1 }),
      ])
    }),
  )

  it(
    "une copie presque vide ne donne rien ; à moitié répondue ou à 10/20 affiché, une médaille (UDR-0205)",
    inRollback(async () => {
      const { classA, awa } = await setup()
      const exercise = await exerciseWith({}, 5)
      const given = await assignment(classA.id, exercise.id)
      const medal = async (answered: number, score: number) => {
        await db().deleteFrom("question_attempts").execute()
        await db().deleteFrom("exercise_sessions").execute()
        const copy = await done(awa.id, exercise.id, score, { classroom_assignment_id: given.id })
        for (const question of exercise.questions.slice(0, answered)) await attempt(copy, { questionId: question.id })
        const found = (await Medals.byAssignment({ assignmentIds: [given.id] })).get(given.id)?.get(awa.id) ?? null
        expect(found !== null, `${answered} réponses, ${score} %`).toBe(Grading.isMedalEarned(score, { answered, questionCount: 5 }))
        return found
      }

      expect([await medal(0, 20), await medal(1, 20), await medal(2, 20), await medal(3, 20)]).toEqual([null, null, null, "bronze"])
      expect([await medal(1, 47), await medal(1, 48)]).toEqual([null, "bronze"])
    }),
  )

  it(
    "une question du cahier compte comme répondue",
    inRollback(async () => {
      const { classA, awa } = await setup()
      const exercise = await exerciseWith({}, 1)
      await kindQuestion(exercise.id, "notebook", [])
      const given = await assignment(classA.id, exercise.id)
      await done(awa.id, exercise.id, 0, { classroom_assignment_id: given.id })

      expect(await Medals.byAssignment({ assignmentIds: [given.id] })).toEqual(one(given.id, one(awa.id, "bronze")))
    }),
  )

  it(
    "la copie d'un élève parti ou anonymisé n'entre dans aucune répartition de classe",
    inRollback(async () => {
      const { classA, exercise, inA, awa } = await setup()
      const [gone, anonymous] = [await student(classA.id), await student(classA.id)]
      for (const { id } of [awa, gone, anonymous]) await treated(id, exercise.id, 90, { classroom_assignment_id: inA.id })
      await leave(gone.id)
      await update("users", anonymous.id, { anonymized_at: new Date() })

      expect(await Medals.byClassroom({ classroomIds: [classA.id] })).toEqual(one(classA.id, one(awa.id, { gold: 1 })))
    }),
  )

  it(
    "la plus haute des deux : la médaille enregistrée ou la copie",
    inRollback(async () => {
      const { classA, exercise, inA, awa } = await setup()
      const { id } = await badge(await treated(awa.id, exercise.id, 72, { classroom_assignment_id: inA.id }), "gold")
      expect(await Medals.byAssignment({ assignmentIds: [inA.id] })).toEqual(one(inA.id, one(awa.id, "gold")))

      await update("exercise_badges", id, { level: "bronze" })
      expect(await Medals.byAssignment({ assignmentIds: [inA.id] })).toEqual(one(inA.id, one(awa.id, "silver")))
      expect(await Medals.byClassroom({ classroomIds: [classA.id] })).toEqual(one(classA.id, one(awa.id, { silver: 1 })))
    }),
  )

  it(
    "copie vide, copie en cours, copie faite seul : aucune médaille sur les trois lectures",
    inRollback(async () => {
      const base = await setup()
      const { exercise, inA, awa } = base
      await done(awa.id, exercise.id, 0, { classroom_assignment_id: inA.id })
      await done(awa.id, exercise.id, 90, { classroom_assignment_id: inA.id })
      await attempt(await session(awa.id, exercise.id, { classroom_assignment_id: inA.id }))
      await treated(awa.id, exercise.id, 100)

      expect(await threeReads(base)).toEqual([new Map(), new Map(), new Map()])
    }),
  )

  it(
    "un exercice assigné deux fois à la classe : une médaille dans la classe, chaque devoir la sienne",
    inRollback(async () => {
      const { school, classA, exercise, inA, awa } = await setup()
      await update("classroom_assignments", inA.id, { status: "archived", archived_at: new Date() })
      const again = await assignment(classA.id, exercise.id)
      await treated(awa.id, exercise.id, 90, { classroom_assignment_id: inA.id })
      await treated(awa.id, exercise.id, 60, { classroom_assignment_id: again.id })

      expect(await Medals.byAssignment({ assignmentIds: [inA.id, again.id] })).toEqual(
        new Map([
          [inA.id, one(awa.id, "gold")],
          [again.id, one(awa.id, "bronze")],
        ]),
      )
      expect(await Medals.byClassroom({ classroomIds: [classA.id] })).toEqual(one(classA.id, one(awa.id, { gold: 1 })))
      expect(await Medals.byStudentInSchool({ schoolId: school.id, studentIds: [awa.id] })).toEqual(one(awa.id, { gold: 1 }))
    }),
  )

  it(
    "rien de demandé : ni médaille ni requête ; byAssignment ne lit que les élèves demandés",
    inRollback(async () => {
      const { school, classA, exercise, inA, awa } = await setup()
      const { result, statements } = await queriesOf(async () => [
        await Medals.byAssignment({ assignmentIds: [] }),
        await Medals.byClassroom({ classroomIds: [] }),
        await Medals.byStudentInSchool({ schoolId: school.id, studentIds: [] }),
      ])
      expect([result, statements]).toEqual([[new Map(), new Map(), new Map()], []])

      for (const { id } of [awa, await student(classA.id)]) await treated(id, exercise.id, 90, { classroom_assignment_id: inA.id })
      expect(await Medals.byAssignment({ assignmentIds: [inA.id], studentIds: [awa.id] })).toEqual(one(inA.id, one(awa.id, "gold")))
    }),
  )
})
