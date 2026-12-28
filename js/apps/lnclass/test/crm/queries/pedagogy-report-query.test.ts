import { create, inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { PedagogyReportQuery } from "#server/infrastructure/crm/queries/pedagogy-report-query.ts"
import {
  assignment,
  classroom,
  database,
  daysAgo,
  done,
  exerciseWith,
  gap,
  publishedEssential,
  pupil,
  queriesOf,
  school,
  session,
  TODAY,
  update,
} from "./support.ts"

database()
const query = new PedagogyReportQuery()

async function world() {
  const own = await school()
  const { id: classroomId, level_id } = await classroom(own)
  const courseIn = async (material: string, category: string) =>
    create("courses", {
      status: "published",
      level_id,
      name: `${material} Tle`,
      material_id: (await create("materials", { name: material, category })).id,
    })
  const maths = await courseIn("Mathématiques", "science")
  return {
    own,
    classroomId,
    maths,
    courseIn,
    read: () => query.call({ schoolId: own.id, today: TODAY }),
    exerciseOf: async (courseId = maths.id) => exerciseWith({ essential_id: (await publishedEssential({ course_id: courseId })).id }),
  }
}
/** Une copie terminée, il y a deux jours sauf avis contraire. */
const copy = (
  studentId: number,
  exerciseId: number,
  score: number,
  { days = 2, assignmentId }: { days?: number; assignmentId?: number } = {},
) =>
  done(studentId, exerciseId, score, {
    started_at: daysAgo(days),
    completed_at: daysAgo(days),
    ...(assignmentId && { classroom_assignment_id: assignmentId }),
  })

test(
  "CA-30 : une école sans rien sur 30 jours a des zéros et pas d'activité ; null pour une inconnue, par publicId ou id",
  inRollback(async () => {
    const { own, classroomId, read } = await world()
    await pupil(classroomId)
    const report = await read()
    expect(report).toEqual({
      schoolId: own.id,
      activeStudentsCount: 0,
      assignmentsCount: 0,
      submissionRate: null,
      averagePercent: null,
      subjects: [],
      gaps: [],
    })
    expect(report?.isActivity).toBe(false)
    expect(await query.call({ publicId: own.public_id, today: TODAY })).toEqual(report)
    expect(await query.call({ publicId: "inconnue" })).toBeNull()
    expect(await query.call({ schoolId: 0 })).toBeNull()
  }),
)

test(
  "élèves actifs, réussite par matière et moyenne générale, sur les 30 derniers jours seulement",
  inRollback(async () => {
    const { classroomId, courseIn, exerciseOf, read } = await world()
    const [one, two] = [await pupil(classroomId), await pupil(classroomId)]
    const maths = await exerciseOf()
    const french = await exerciseOf((await courseIn("Français", "literature")).id)
    await copy(one.id, maths.id, 80)
    await copy(two.id, maths.id, 60, { days: 29 })
    await copy(one.id, french.id, 50)
    await copy(two.id, maths.id, 10, { days: 40 })
    await session(one.id, maths.id, { started_at: daysAgo(1) })

    expect(await read()).toMatchObject({
      activeStudentsCount: 2,
      subjects: [
        { name: "Français", category: "literature", averagePercent: 50, sessionsCount: 1 },
        { name: "Mathématiques", category: "science", averagePercent: 70, sessionsCount: 2 },
      ],
      averagePercent: 63,
    })
  }),
)

test(
  "ni l'élève d'une autre école, ni l'anonymisé, ni le parti ne comptent",
  inRollback(async () => {
    const { classroomId, exerciseOf, read } = await world()
    const exercise = await exerciseOf()
    const others = [
      await pupil((await classroom()).id),
      await pupil(classroomId, { leftAt: daysAgo(1) }),
      await pupil(classroomId, { anonymized_at: daysAgo(1) }),
    ]
    for (const { id } of others) await copy(id, exercise.id, 90)
    expect(await read()).toMatchObject({ activeStudentsCount: 0, subjects: [] })
  }),
)

test(
  "taux de rendu : élèves qui ont rendu sur élèves sollicités, sur les devoirs des 30 derniers jours",
  inRollback(async () => {
    const { classroomId, exerciseOf, read } = await world()
    const exercise = await exerciseOf()
    const { id: assignmentId } = await assignment(classroomId, exercise.id, { assigned_at: daysAgo(3) })
    await assignment(classroomId, (await exerciseOf()).id, { assigned_at: daysAgo(40) })
    await assignment(classroomId, (await exerciseOf()).id, { assigned_at: daysAgo(3), status: "archived" })
    const alone = await read()
    expect(alone).toMatchObject({ assignmentsCount: 1, submissionRate: null })
    expect(alone?.isActivity).toBe(true)

    const [first, second] = [await pupil(classroomId), await pupil(classroomId), await pupil(classroomId), await pupil(classroomId)]
    await copy(first.id, exercise.id, 90, { assignmentId })
    await copy(first.id, exercise.id, 95, { assignmentId })
    await copy(second.id, exercise.id, 70, { assignmentId })
    expect(await read()).toMatchObject({ assignmentsCount: 1, submissionRate: 50 })
  }),
)

test(
  "les cinq lacunes les plus fréquentes, avec le nombre d'élèves et jamais un nom",
  inRollback(async () => {
    const { classroomId, maths, read } = await world()
    const pupils = [await pupil(classroomId, { first_name: "Prénom" }), await pupil(classroomId), await pupil(classroomId)] as const
    const fiches = []
    for (let index = 0; index < 7; index++) {
      const fiche = await publishedEssential({ course_id: maths.id })
      await update("essentials", fiche.id, { name: `Fiche ${index}` })
      fiches.push(fiche.id)
    }
    const [zero = 0, one = 0, two = 0, three = 0, four = 0, five = 0, resolved = 0] = fiches
    for (const { id } of pupils) await gap(id, one)
    for (const { id } of pupils.slice(0, 2)) await gap(id, four)
    for (const fiche of [five, three, zero, two]) await gap(pupils[0].id, fiche)
    for (const { id } of pupils) await gap(id, resolved, { status: "remediated" })

    const report = await read()
    expect(report?.gaps).toEqual([
      { name: "Fiche 1", courseName: "Mathématiques Tle", studentsCount: 3 },
      { name: "Fiche 4", courseName: "Mathématiques Tle", studentsCount: 2 },
      { name: "Fiche 0", courseName: "Mathématiques Tle", studentsCount: 1 },
      { name: "Fiche 2", courseName: "Mathématiques Tle", studentsCount: 1 },
      { name: "Fiche 3", courseName: "Mathématiques Tle", studentsCount: 1 },
    ])
    expect(JSON.stringify(report)).not.toContain("Prénom")
  }),
)

test(
  "six requêtes quel que soit le nombre d'élèves, de matières et de lacunes",
  inRollback(async () => {
    const { classroomId, courseIn, exerciseOf, read } = await world()
    const cost = async () => (await queriesOf(read)).statements.length
    await copy((await pupil(classroomId)).id, (await exerciseOf()).id, 80)
    const few = await cost()
    for (const material of ["Français", "Anglais", "Histoire"]) {
      const exercise = await exerciseOf((await courseIn(material, "literature")).id)
      const { id } = await pupil(classroomId)
      await copy(id, exercise.id, 60)
      await gap(id, exercise.essential_id ?? 0)
    }
    expect([few, await cost()]).toEqual([6, 6])
  }),
)
