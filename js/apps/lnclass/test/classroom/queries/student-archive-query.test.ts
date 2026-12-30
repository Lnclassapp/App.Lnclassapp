import { create } from "@lnclass/db/testing"
import { expect } from "vitest"
import { StudentArchiveQuery } from "#server/infrastructure/classroom/queries/student-archive-query.ts"
import { attempt, done, queriesOf, session, student } from "../../assessment/queries/support.ts"
import { createClassroom, createEssential, createLevel, exerciseOf, lessonWide } from "../../catalog/queries/support.ts"
import { ago, createCourse, createMaterial, databaseAt, test } from "./reads-support.ts"

databaseAt("2026-10-15T12:00:00Z")

const query = new StudentArchiveQuery()

async function setup() {
  const school = await create("schools", { name: "Lycée Moderne de Bouaké" })
  const maths = await createMaterial("Mathématiques")
  const awa = await student()
  /** answered : une réponse donnée (la copie est traitée, elle a une médaille) ; sans elle, une copie vide. */
  const finished = async (title: string, completed_at: Date, { score = 80, by = awa, answered = false } = {}) => {
    const exercise = await exerciseOf(await createEssential(await createCourse({ material: maths })), { title })
    const copy = await done(by.id, exercise.id, score, { completed_at })
    if (answered) await attempt(copy)
  }
  const joined = (classroom: { id: number }, joined_at: Date, left_at: Date | null = null) =>
    create("classroom_students", { classroom_id: classroom.id, student_id: awa.id, primary: true, joined_at, left_at })
  const subject = { materialName: "Mathématiques", materialSlug: "mathematiques", materialCategory: "science" }
  return { school, maths, awa, finished, joined, subject, archive: () => query.call({ studentId: awa.id }) }
}

test("les classes quittées ou archivées, la plus récente d'abord, avec établissement, année et période", async () => {
  const { school, joined, archive } = await setup()
  const [first, second, left] = [ago(730), ago(365), ago(30)]
  const fourth = { school_id: school.id, name: "4ème 2", level_id: (await createLevel("4ème")).id, school_year: "2024-2025" }
  await joined(await createClassroom({ ...fourth, status: "archived" }), first)
  const voltaire = await create("schools", { name: "Collège Voltaire" })
  const third = { school_id: voltaire.id, name: "3ème 4", level_id: (await createLevel("3ème")).id, school_year: "2025-2026" }
  await joined(await createClassroom(third), second, left)
  await student((await createClassroom({ school_id: school.id })).id)

  expect((await archive()).classrooms).toEqual([
    {
      name: "3ème 4",
      levelName: "3ème",
      schoolName: "Collège Voltaire",
      schoolYear: "2025-2026",
      joinedAt: second,
      leftAt: left,
      current: false,
    },
    {
      name: "4ème 2",
      levelName: "4ème",
      schoolName: "Lycée Moderne de Bouaké",
      schoolYear: "2024-2025",
      joinedAt: first,
      leftAt: null,
      current: false,
    },
  ])
})

test("après un changement de classe, l'ancienne garde sa période, l'active est la classe actuelle", async () => {
  const { school, joined, archive } = await setup()
  const [joinedAt, movedAt] = [ago(40), ago(3)]
  await joined(await createClassroom({ school_id: school.id, name: "2nde A" }), joinedAt, movedAt)
  await joined(await createClassroom({ name: "2nde C" }), movedAt)

  const { classrooms } = await archive()
  expect(classrooms.map((row) => [row.name, row.joinedAt, row.leftAt, row.current])).toEqual([
    ["2nde C", movedAt, null, true],
    ["2nde A", joinedAt, movedAt, false],
  ])
  expect(new Set(classrooms.map(({ schoolYear }) => schoolYear)).size).toBe(1)
})

test("chaque exercice terminé, le plus récent d'abord, de tout niveau ; ni les commencés ni ceux d'un autre", async () => {
  const { maths, awa, finished, subject, archive } = await setup()
  const [older, newer] = [new Date("2025-03-02T10:00:00Z"), new Date("2026-01-15T09:00:00Z")]
  await finished("Fractions", older, { score: 45 })
  await finished("Équations", newer, { answered: true })
  await session(awa.id, (await lessonWide(await createCourse({ material: maths }))).id)
  await finished("Autre élève", newer, { by: await student() })

  expect((await archive()).results).toEqual([
    { exerciseTitle: "Équations", ...subject, scorePercent: 80, completedAt: newer, medal: "gold" },
    { exerciseTitle: "Fractions", ...subject, scorePercent: 45, completedAt: older, medal: null },
  ])
})

test("un exercice terminé de toute la leçon (sans notion) est archivé aussi", async () => {
  const { maths, awa, subject, archive } = await setup()
  const completedAt = new Date("2026-02-03T08:00:00Z")
  const wide = await lessonWide(await createCourse({ material: maths }), { title: "Toute la leçon" })
  await done(awa.id, wide.id, 70, { completed_at: completedAt })

  expect((await archive()).results).toEqual([{ exerciseTitle: "Toute la leçon", ...subject, scorePercent: 70, completedAt, medal: null }])
})

test("au-delà de la limite : les plus récents seulement, mais le vrai total de l'élève", async () => {
  const { maths, awa, finished } = await setup()
  for (const index of [1, 2, 3]) await finished(`Exercice ${index}`, new Date(Date.UTC(2026, 0, index)))
  await session(awa.id, (await lessonWide(await createCourse({ material: maths }))).id)
  await finished("Autre élève", ago(1), { by: await student() })

  const capped = await new StudentArchiveQuery({ resultsLimit: 2 }).call({ studentId: awa.id })
  expect(capped.results.map(({ exerciseTitle }) => exerciseTitle)).toEqual(["Exercice 3", "Exercice 2"])
  expect(capped.completedCount).toBe(3)
})

test("une archive existe dès une classe ou un exercice terminé ; trois requêtes", async () => {
  const { school, maths, awa, finished, joined, archive } = await setup()
  expect(await query.any({ studentId: awa.id })).toBe(false)
  expect(await archive()).toEqual({ classrooms: [], results: [], completedCount: 0 })

  await session(awa.id, (await lessonWide(await createCourse({ material: maths }))).id)
  expect(await query.any({ studentId: awa.id })).toBe(false)
  expect((await archive()).completedCount).toBe(0)
  await finished("Fractions", ago(1))
  expect(await query.any({ studentId: awa.id })).toBe(true)

  await joined(await createClassroom({ school_id: school.id }), ago(365), ago(1))
  expect(await query.any({ studentId: (await student((await createClassroom()).id)).id })).toBe(true)
  expect((await queriesOf(archive)).statements).toHaveLength(3)
})
