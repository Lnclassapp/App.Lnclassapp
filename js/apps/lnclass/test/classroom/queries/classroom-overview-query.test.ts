import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { type BadgeLevel, Grading } from "@lnclass/domain/assessment/entities/grading"
import pg from "pg"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import {
  ClassroomOverviewQuery,
  type Overview,
  type StudentRow,
} from "#server/infrastructure/classroom/queries/classroom-overview-query.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(async () => {
  vi.useRealTimers()
  await database.drop()
})

const TODAY = "2026-10-15"
const NOW = new Date("2026-10-15T12:00:00Z")
const HOUR = 3_600_000
/** Il y a tant de jours (négatif : dans tant de jours). */
const ago = (days: number, hours = 0) => new Date(NOW.getTime() - days * 24 * HOUR - hours * HOUR)
const october = (day: number, hour = 10) => new Date(Date.UTC(2026, 9, day, hour))
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
})

type Classroom = { id: number; public_id: string; school_id: number }
type Exercise = { id: number }
type Person = { first_name?: string; last_name?: string; contact?: string; joined_at?: Date; joined_via?: string; left_at?: Date }

const overviewOf = async (classroom: Classroom, input: object = {}): Promise<Overview> => {
  const result = await new ClassroomOverviewQuery().call({ publicId: classroom.public_id, showRoster: true, ...input })
  if (!result) throw new Error("classe inconnue")
  return result
}
const studentsOf = (result: Overview): StudentRow[] => {
  if (!result.students) throw new Error("liste non lue")
  return result.students
}
const ids = (result: Overview) => studentsOf(result).map((row) => row.publicId)
const sole = (result: Overview): StudentRow => {
  const [row, ...others] = studentsOf(result)
  if (!row || others.length > 0) throw new Error("un seul élève attendu")
  return row
}

/** Un exercice publié, dans son propre cours (de la matière donnée). */
async function exercise(attributes: object = {}, materialId?: number) {
  const course = await create("courses", { status: "published", ...(materialId ? { material_id: materialId } : {}) })
  return create("exercises", { course_id: course.id, status: "published", ...attributes })
}
const assign = (classroom: Classroom, { id }: Exercise, attributes: object = {}) =>
  create("classroom_assignments", {
    classroom_id: classroom.id,
    assignable_type: "Exercise",
    assignable_id: id,
    assigned_at: ago(3),
    ...attributes,
  })
const OVERDUE = { due_on: "2026-10-14", assigned_at: ago(3) }

async function student(classroom: Classroom, { first_name = "Awa", last_name = "Koné", contact, ...membership }: Person = {}) {
  const user = await create("users", { first_name, last_name, ...(contact ? { contact } : {}) })
  await create("classroom_students", { classroom_id: classroom.id, student_id: user.id, primary: true, joined_at: NOW, ...membership })
  return user
}
async function roster(classroom: Classroom, count: number, last_name = "Élève") {
  const users = []
  for (let index = 0; index < count; index++) {
    users.push(await student(classroom, { first_name: `N${String(index).padStart(2, "0")}`, last_name, joined_at: ago(30) }))
  }
  return users
}
const completed = (studentId: number, attributes: object = {}) =>
  create("exercise_sessions", {
    student_id: studentId,
    status: "completed",
    score_percent: 100,
    started_at: NOW,
    completed_at: NOW,
    ...attributes,
  })
type Assignment = { id: number; assignable_id: number }
const handIn = (studentId: number, assignment: Assignment, attributes: object = {}) =>
  completed(studentId, { exercise_id: assignment.assignable_id, classroom_assignment_id: assignment.id, ...attributes })

/** Comme la clôture (ADR-0033) : le niveau du score, gardé s'il dépasse celui déjà détenu. */
async function recordMedal(session: { id: number; student_id: number; exercise_id: number; score_percent: number | null }) {
  const level: BadgeLevel = Grading.badgeFor(session.score_percent ?? 0)
  await create("exercise_badges", {
    student_id: session.student_id,
    exercise_id: session.exercise_id,
    exercise_session_id: session.id,
    level,
    awarded_at: NOW,
  })
}

/** Le prof des matières données dans l'établissement de la classe. */
async function teacher(classroom: Classroom, materialIds: number[]) {
  const { id } = await create("users", { role: "teacher" })
  await create("teacher_schools", { teacher_id: id, school_id: classroom.school_id, primary: true })
  await create("teacher_classrooms", { teacher_id: id, classroom_id: classroom.id })
  await teaches(id, classroom.school_id, materialIds)
  return id
}
async function teaches(teacherId: number, schoolId: number, materialIds: number[]) {
  for (const [index, material_id] of materialIds.entries()) {
    await create("teacher_school_materials", { teacher_id: teacherId, school_id: schoolId, material_id, created_at: ago(30, -index) })
  }
}
const material = async (name: string, attributes: object = {}) => create("materials", { name, category: "science", ...attributes })

/** graded([85, 75]) : un élève et une copie médaillée par score, sur les exercices assignés à la classe, dans l'ordre. */
function gradebook(classroom: Classroom) {
  const assignments: Assignment[] = []
  let number = 0
  const at = async (index: number) => {
    const known = assignments[index]
    if (known) return known
    const row = await assign(classroom, await exercise())
    assignments[index] = row
    return row
  }
  const graded = async (scores: number[], first_name = "Élève", { blank = false } = {}) => {
    const user = await student(classroom, { first_name, last_name: `N${++number}`, joined_at: ago(30) })
    for (const [index, score_percent] of scores.entries()) {
      const session = await handIn(user.id, await at(index), { score_percent })
      if (!blank) await recordMedal(session)
    }
    return user
  }
  return { graded, at }
}

async function countQueries(read: () => Promise<unknown>): Promise<number> {
  const query = vi.spyOn(pg.Client.prototype, "query")
  await read()
  const count = query.mock.calls.length
  query.mockRestore()
  return count
}

describe("ClassroomOverviewQuery : la page", () => {
  it(
    "une classe vide : tous les champs, listes vides ; une classe inconnue : null",
    inRollback(async () => {
      expect(await overviewOf(await create("classrooms"))).toEqual({
        students: [],
        studentsTotal: 0,
        badgeFilter: null,
        stateFilter: null,
        lateTotal: null,
        upToDateTotal: null,
        notYetTotal: 0,
        newStudentsCount: 0,
        sessionDays: null,
        assignments: [],
        courses: [],
        schoolSigle: null,
        noMaterial: false,
      })
      expect(await new ClassroomOverviewQuery().call({ publicId: "inconnue", showRoster: true })).toBeNull()
    }),
  )

  it(
    "le sigle de l'établissement",
    inRollback(async () => {
      const school = await create("schools", { sigle: "CSMT" })
      expect((await overviewOf(await create("classrooms", { school_id: school.id }))).schoolSigle).toBe("CSMT")
    }),
  )

  it(
    "jours de séance : ceux de l'enseignant pour cette classe, triés ; vides s'il n'en a pas ; null pour l'équipe",
    inRollback(async () => {
      const [classroom, other] = [await create("classrooms"), await create("classrooms")]
      const [mine, colleague, silent] = [await teacher(classroom, []), await teacher(classroom, []), await teacher(classroom, [])]
      await create("teacher_classrooms", { teacher_id: mine, classroom_id: other.id })
      const day = (teacher_id: number, classroom_id: number, weekday: number) =>
        create("classroom_session_days", { teacher_id, classroom_id, weekday })
      await day(mine, classroom.id, 4)
      await day(mine, classroom.id, 1)
      await day(colleague, classroom.id, 2)
      await day(mine, other.id, 5)
      await day(mine, classroom.id, 6)

      expect((await overviewOf(classroom, { teacherId: mine })).sessionDays).toEqual([1, 4])
      expect((await overviewOf(classroom, { teacherId: silent })).sessionDays).toEqual([])
      expect((await overviewOf(classroom)).sessionDays).toBeNull()
    }),
  )

  it(
    "exercices assignés : actifs, par échéance puis du plus récent au plus ancien, sans échéance à la fin",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const svt = await material("SVT")
      const give = async (title: string, day: number, attributes: object = {}, target: Classroom = classroom) =>
        assign(target, await exercise({ title }, svt.id), { assigned_at: october(day, 9), ...attributes })
      await give("Sans date, ancien", 5)
      await give("Pour le 12", 5, { due_on: "2026-10-12" })
      await give("Sans date, récent", 6)
      const first = await give("Pour le 8", 6, { due_on: "2026-10-08" })
      await give("Retiré", 6, { status: "archived", archived_at: NOW })
      await give("Autre classe", 6, {}, await create("classrooms"))

      const { assignments } = await overviewOf(classroom)
      expect(assignments.map((row) => row.exerciseTitle)).toEqual(["Pour le 8", "Pour le 12", "Sans date, récent", "Sans date, ancien"])
      expect(assignments[0]).toEqual({
        publicId: first.public_id,
        exerciseTitle: "Pour le 8",
        materialName: "SVT",
        materialCategory: "science",
        dueOn: "2026-10-08",
        counts: null,
        comprehension: null,
        exerciseType: "fixation",
        materialSlug: svt.slug,
      })
      expect(assignments[3]?.dueOn).toBeNull()
    }),
  )

  it(
    "les trois comptes d'un exercice assigné, lus seulement avec showFollowUp",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const assignment = await assign(classroom, await exercise(), { due_on: "2026-10-08", assigned_at: october(5, 9) })
      await assign(classroom, await exercise())
      for (const day of [8, 8, 9])
        await handIn((await student(classroom)).id, assignment, { completed_at: october(day), started_at: october(day) })
      await student(classroom)

      expect((await overviewOf(classroom, { showFollowUp: true })).assignments.map((row) => row.counts)).toEqual([
        { done: 3, late: 1, pending: 1 },
        { done: 0, late: 0, pending: 4 },
      ])
      expect((await overviewOf(classroom)).assignments.map((row) => row.counts)).toEqual([null, null])
    }),
  )

  it(
    "le résumé de compréhension, lu seulement avec showFollowUp, comme les comptes",
    inRollback(async () => {
      const classroom = await create("classrooms")
      await assign(classroom, await exercise(), { assigned_at: ago(2) })
      const assignment = await assign(classroom, await exercise(), { assigned_at: ago(1) })
      for (const score_percent of [100, 85, 72, 65, 40, 30]) {
        await recordMedal(await handIn((await student(classroom)).id, assignment, { score_percent }))
      }

      const [done, nobody] = (await overviewOf(classroom, { showFollowUp: true })).assignments
      expect(done).toMatchObject({
        publicId: assignment.public_id,
        comprehension: { category: "acquired", badgeCounts: { bronze: 3, silver: 1, gold: 1, diamond: 1 } },
        counts: { done: 6, late: 0, pending: 0 },
      })
      expect(nobody?.comprehension).toEqual({ category: null, badgeCounts: { bronze: 0, silver: 0, gold: 0, diamond: 0 } })
      expect((await overviewOf(classroom)).assignments.map((row) => row.comprehension)).toEqual([null, null])
    }),
  )

  it(
    "cours : publiés, du niveau, sans série ou de sa série, de la matière de l'enseignant ; toutes les matières pour l'équipe",
    inRollback(async () => {
      const level_id = (await create("levels", { name: "Tle" })).id
      const series_id = (await create("series", { name: "D" })).id
      const classroom = await create("classrooms", { level_id, series_id })
      const [svt, maths] = [await material("SVT"), await material("Mathématiques")]
      const course = (name: string, attributes: object = {}) =>
        create("courses", { name, level_id, series_id: null, material_id: svt.id, status: "published", ...attributes })
      const genetics = await course("Génétique", { series_id, subtitle: "Hérédité" })
      for (const [index, status] of ["published", "published", "draft"].entries()) {
        await create("essentials", { course_id: genetics.id, status, position: index + 1 })
      }
      await course("Botanique")
      await course("Fonctions", { material_id: maths.id })
      await course("Série C", { series_id: (await create("series", { name: "C" })).id })
      await course("Autre niveau", { level_id: (await create("levels", { name: "1ère" })).id })
      await course("Brouillon", { series_id, status: "draft" })

      const { courses } = await overviewOf(classroom, { teacherId: await teacher(classroom, [svt.id]) })
      expect(courses.map((row) => [row.name, row.essentialsCount])).toEqual([
        ["Botanique", 0],
        ["Génétique", 2],
      ])
      expect(courses[1]).toEqual({
        slug: genetics.slug,
        name: "Génétique",
        subtitle: "Hérédité",
        levelName: "Tle",
        seriesName: "D",
        materialName: "SVT",
        materialCategory: "science",
        essentialsCount: 2,
        materialSlug: svt.slug,
      })
      expect((await overviewOf(classroom)).courses.map((row) => row.name)).toEqual(["Fonctions", "Botanique", "Génétique"])
    }),
  )

  it(
    "EPM-18, EPM-19 : ses matières dans l'établissement de la classe, dans son ordre ; pas celles d'un autre de ses établissements",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const { level_id } = classroom
      const [svt, pc, maths] = [await material("SVT"), await material("Physique-Chimie"), await material("Mathématiques")]
      const both = await teacher(classroom, [svt.id, pc.id])
      const elsewhere = await create("teacher_schools", { teacher_id: both })
      await teaches(both, elsewhere.school_id, [maths.id])
      const colleague = await teacher(classroom, [maths.id])
      for (const [{ id }, name] of [
        [pc, "Optique"],
        [svt, "Génétique"],
        [maths, "Fonctions"],
        [svt, "Botanique"],
      ] as const) {
        await create("courses", { level_id, material_id: id, name, status: "published" })
      }

      expect((await overviewOf(classroom, { teacherId: both })).courses.map((row) => [row.materialSlug, row.name])).toEqual([
        [svt.slug, "Botanique"],
        [svt.slug, "Génétique"],
        [pc.slug, "Optique"],
      ])
      expect((await overviewOf(classroom, { teacherId: colleague })).courses.map((row) => row.name)).toEqual(["Fonctions"])
    }),
  )
})

describe("ClassroomOverviewQuery : la liste des élèves", () => {
  it(
    "sans showRoster, aucun élève n'est lu, un exercice assigné n'y change rien (CS#B8)",
    inRollback(async () => {
      const classroom = await create("classrooms")
      await assign(classroom, await exercise())
      const awa = await student(classroom)

      expect(ids(await overviewOf(classroom))).toEqual([awa.public_id])
      expect(await overviewOf(classroom, { showRoster: false, search: "awa", today: TODAY })).toMatchObject({
        students: null,
        studentsTotal: null,
        badgeFilter: null,
        newStudentsCount: null,
      })
    }),
  )

  it(
    "la liste nomme les élèves présents, avec leur numéro masqué et leur dernier score",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const koffi = await student(classroom, { first_name: "Koffi", last_name: "Yao", contact: "0102030405" })
      const awa = await student(classroom, { last_name: "Bamba", contact: "0708090011" })
      await student(classroom, { last_name: "Parti", left_at: NOW })
      await student(await create("classrooms"), { last_name: "Ailleurs" })
      await completed(koffi.id, { score_percent: 40, completed_at: ago(2) })
      const last = await completed(koffi.id, { score_percent: 75, completed_at: ago(1) })
      await completed(koffi.id, { score_percent: 50, completed_at: ago(3) })
      await create("exercise_sessions", { student_id: koffi.id })
      await completed((await student(await create("classrooms"))).id, { score_percent: 10 })

      const students = studentsOf(await overviewOf(classroom))
      expect(students.map((row) => row.publicId)).toEqual([awa.public_id, koffi.public_id])
      expect(students[1]).toMatchObject({
        displayName: "Koffi Yao",
        contact: "01 •• •• •• 05",
        lastScorePercent: 75,
        lastSessionPublicId: last.public_id,
      })
      expect(students[0]).toMatchObject({
        displayName: "Awa Bamba",
        contact: "07 •• •• •• 11",
        lastScorePercent: null,
        lastSessionPublicId: null,
      })
    }),
  )

  it(
    "IE-22 : le numéro d'un élève sort masqué, pour tout lecteur, jamais en entier",
    inRollback(async () => {
      const classroom = await create("classrooms")
      await student(classroom, { contact: "0701020304" })
      for (const teacherId of [await teacher(classroom, []), null]) {
        const row = sole(await overviewOf(classroom, { teacherId }))
        expect(row.contact).toBe("07 •• •• •• 04")
        expect(JSON.stringify(row)).not.toContain("0701020304")
      }
    }),
  )

  it(
    "chaque élève porte la version de sa photo, null sans photo (ADR-0060)",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const bamba = await student(classroom, { last_name: "Bamba", joined_at: ago(30) })
      await student(classroom, { last_name: "Yao", joined_at: ago(30) })
      const blob = await create("active_storage_blobs", { checksum: "ab+/cd==" })
      await create("active_storage_attachments", { name: "photo", record_type: "Orm::User", record_id: bamba.id, blob_id: blob.id })

      expect(studentsOf(await overviewOf(classroom)).map((row) => row.photoVersion)).toEqual(["ab-_cd", null])
    }),
  )

  it(
    "IL-13 : nouveaux arrivés en tête, du plus récent au plus ancien, avec leur voie ; les autres par nom",
    inRollback(async () => {
      const classroom = await create("classrooms")
      await student(classroom, { first_name: "Koffi", last_name: "Yao", joined_at: ago(2) })
      await student(classroom, { first_name: "Awa", last_name: "Bamba", joined_via: "link", joined_at: ago(10) })
      await student(classroom, { first_name: "Zoé", last_name: "Zran", joined_via: "link", joined_at: ago(0, 1) })
      await student(classroom, { first_name: "Ali", last_name: "Cissé", joined_via: "code", joined_at: ago(365) })
      await student(classroom, { first_name: "Éva", last_name: "Diallo", joined_at: ago(7) })
      await student(classroom, { joined_at: ago(1), left_at: NOW })
      await student(await create("classrooms"), { joined_at: ago(1) })

      const result = await overviewOf(classroom)
      expect(studentsOf(result).map((row) => [row.displayName, row.newcomer, row.joinedVia])).toEqual([
        ["Zoé Zran", true, "link"],
        ["Koffi Yao", true, "standard"],
        ["Awa Bamba", false, "link"],
        ["Ali Cissé", false, "code"],
        ["Éva Diallo", false, "standard"],
      ])
      expect(result.newStudentsCount).toBe(2)
    }),
  )

  it(
    "IL-13 : le compte des nouveaux est celui de la classe, pas celui de la recherche",
    inRollback(async () => {
      const classroom = await create("classrooms")
      await student(classroom, { last_name: "Bamba", joined_at: ago(1) })
      await student(classroom, { first_name: "Koffi", last_name: "Yao", joined_at: ago(2) })

      const result = await overviewOf(classroom, { search: "awa" })
      expect([result.students?.length, result.newStudentsCount]).toEqual([1, 2])
    }),
  )

  it(
    "FU-48 : la recherche par nom, sans casse ni accents ; elle ne filtre pas les exercices",
    inRollback(async () => {
      const classroom = await create("classrooms")
      await assign(classroom, await exercise({ title: "Algèbre" }))
      await student(classroom, { last_name: "Bamba" })
      await student(classroom, { first_name: "Koffi", last_name: "Yao" })
      await student(classroom, { first_name: "Éloïse", last_name: "Kouamé" })
      await student(await create("classrooms"), { last_name: "Ailleurs" })
      const search = async (term: string | null) => studentsOf(await overviewOf(classroom, { search: term })).map((row) => row.displayName)

      expect(await search("awa")).toEqual(["Awa Bamba"])
      expect(await search("  AWA  BAMBA ")).toEqual(["Awa Bamba"])
      expect(await search("eloise kouame")).toEqual(["Éloïse Kouamé"])
      expect(await search("yào")).toEqual(["Koffi Yao"])
      for (const term of ["zzz", "%"]) expect(await search(term), term).toEqual([])
      for (const term of ["", null]) expect(await search(term), String(term)).toHaveLength(3)

      const result = await overviewOf(classroom, { search: "algèbre" })
      expect([result.students, result.assignments.map((row) => row.exerciseTitle)]).toEqual([[], ["Algèbre"]])
    }),
  )

  it(
    "CL-15 : tous les élèves sont rendus ; studentsTotal compte ceux du filtre et de la recherche ; les nouveaux en tête",
    inRollback(async () => {
      const classroom = await create("classrooms")
      await roster(classroom, 9, "Koné")
      await roster(classroom, 5, "Bamba")
      const first = await student(classroom, { last_name: "Arrivé0", joined_at: ago(3) })
      const second = await student(classroom, { last_name: "Arrivé1", joined_at: ago(4) })

      const all = await overviewOf(classroom)
      expect([all.students?.length, all.studentsTotal, all.badgeFilter, all.newStudentsCount]).toEqual([16, 16, null, 2])
      expect(ids(all).slice(0, 2)).toEqual([first.public_id, second.public_id])
      const found = await overviewOf(classroom, { search: "kon" })
      expect([found.students?.length, found.studentsTotal]).toEqual([9, 9])
    }),
  )
})

describe("ClassroomOverviewQuery : « fait seul » (CA-16)", () => {
  const practise = (studentId: number, daysAgo: number, { hour = 10, ...attributes }: { hour?: number; [key: string]: unknown } = {}) =>
    completed(studentId, { started_at: october(15 - daysAgo, hour), ...attributes })
  const count = async (classroom: Classroom, input: object = { today: TODAY }) => sole(await overviewOf(classroom, input)).selfPracticeCount

  it(
    "un exercice non donné terminé il y a 3 jours compte 1 ; il y a 8 jours, 0",
    inRollback(async () => {
      const classroom = await create("classrooms")
      await practise((await student(classroom, { last_name: "Bamba", joined_at: ago(30) })).id, 3)
      await practise((await student(classroom, { last_name: "Yao", joined_at: ago(30) })).id, 8)
      expect(studentsOf(await overviewOf(classroom, { today: TODAY })).map((row) => row.selfPracticeCount)).toEqual([1, 0])
    }),
  )

  it(
    "la fenêtre va du 6e jour avant, à minuit d'Abidjan, à la fin d'aujourd'hui",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const { id } = await student(classroom)
      await practise(id, 7, { hour: 23 })
      await practise(id, -1, { hour: 0 })
      expect(await count(classroom)).toBe(0)
      await practise(id, 6, { hour: 0 })
      await practise(id, 0, { hour: 23 })
      expect(await count(classroom)).toBe(2)
    }),
  )

  it(
    "une session assignée, une remédiation, une session commencée ou celle d'un autre élève ne comptent pas",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const { id } = await student(classroom)
      await handIn(id, await assign(classroom, await exercise()), { started_at: october(14) })
      const source = await practise(id, 20, { score_percent: 40 })
      const gap = await create("knowledge_gaps", { student_id: id, source_session_id: source.id })
      await practise(id, 1, { kind: "remediation", knowledge_gap_id: gap.id })
      await create("exercise_sessions", { student_id: id, started_at: october(14) })
      await practise((await student(await create("classrooms"))).id, 1)
      await practise(id, 2)
      expect(await count(classroom)).toBe(1)
    }),
  )

  it(
    "par défaut, aujourd'hui est la date d'Abidjan",
    inRollback(async () => {
      const classroom = await create("classrooms")
      await practise((await student(classroom)).id, 3)
      expect(await count(classroom, {})).toBe(1)
      vi.setSystemTime(october(22, 12))
      expect(await count(classroom, {})).toBe(0)
    }),
  )

  it(
    "le compte de toute la liste se lit en une requête, quel que soit le nombre d'élèves",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const read = () => overviewOf(classroom, { today: TODAY })
      await practise((await student(classroom)).id, 1)
      const few = await countQueries(read)
      for (let index = 0; index < 3; index++) await practise((await student(classroom)).id, 2)

      expect(await countQueries(read)).toBe(few)
      expect(studentsOf(await read()).map((row) => row.selfPracticeCount)).toEqual([1, 1, 1, 1])
    }),
  )
})

describe("ClassroomOverviewQuery : en retard et à jour", () => {
  /** Un élève à jour (« Aaa ») et `count` en retard (« Zzz »), sur un exercice échu la veille. */
  async function setup(count: number) {
    const classroom = await create("classrooms")
    const [done] = await roster(classroom, 1, "Aaa")
    if (!done) throw new Error("élève attendu")
    const waiting = (await roster(classroom, count, "Zzz")).map((user) => user.public_id)
    const give = async () => handIn(done.id, await assign(classroom, await exercise(), OVERDUE), { score_percent: 80 })
    return { classroom, done, waiting, give }
  }

  it(
    "CA-8 : les élèves en retard passent avant les autres ; les deux totaux comptent toute la classe, recherche ou non",
    inRollback(async () => {
      const { classroom, done, waiting, give } = await setup(6)
      expect(await overviewOf(classroom)).toMatchObject({ lateTotal: null, upToDateTotal: null })
      await give()

      const found = await overviewOf(classroom, { search: "aaa" })
      expect([found.lateTotal, found.upToDateTotal, ids(found)]).toEqual([6, 1, [done.public_id]])
      expect(ids(await overviewOf(classroom))).toEqual([...waiting, done.public_id])
    }),
  )

  it(
    "le filtre d'état garde les élèves en retard ou à jour ; un badge le remplace ; sans exercice, il est ignoré",
    inRollback(async () => {
      const { classroom, done, waiting, give } = await setup(2)
      const ignored = await overviewOf(classroom, { state: "late" })
      expect([ignored.stateFilter, ignored.students?.length]).toEqual([null, 3])
      await give()

      const late = await overviewOf(classroom, { state: "late" })
      expect([ids(late), late.stateFilter]).toEqual([waiting, "late"])
      const upToDate = await overviewOf(classroom, { state: "up_to_date" })
      expect(upToDate).toMatchObject({ stateFilter: "up_to_date", lateTotal: 2, upToDateTotal: 1 })
      expect(ids(upToDate)).toEqual([done.public_id])
      expect((await overviewOf(classroom, { state: "inconnu" })).stateFilter).toBeNull()
      expect(await overviewOf(classroom, { state: "late", badge: "bronze" })).toMatchObject({ stateFilter: null, studentsTotal: 0 })
      expect((await overviewOf(classroom, { state: "up_to_date", search: "z" })).studentsTotal).toBe(0)
      expect((await overviewOf(classroom)).notYetTotal).toBe(3)
    }),
  )

  it(
    "CA-8 : sans exercice échu, personne n'est en retard ; échu et jamais rendu, tous le sont, triés par nom",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const users = await roster(classroom, 3)
      await assign(classroom, await exercise(), { due_on: "2026-10-17", assigned_at: ago(1) })
      expect(await overviewOf(classroom)).toMatchObject({ lateTotal: 0, upToDateTotal: 3 })

      await assign(classroom, await exercise(), OVERDUE)
      const result = await overviewOf(classroom)
      expect(result).toMatchObject({ lateTotal: 3, upToDateTotal: 0 })
      expect(ids(result)).toEqual(users.map((user) => user.public_id))
      expect(studentsOf(result).map((row) => row.lateCount)).toEqual([1, 1, 1])
    }),
  )

  it(
    "un enseignant ne lit que les devoirs de ses matières, et ses retards ne comptent qu'eux ; l'équipe lit tout",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const [maths, french] = [await material("Mathématiques"), await material("Français", { category: "literature" })]
      const teacherId = await teacher(classroom, [maths.id])
      await student(classroom)
      await assign(classroom, await exercise({ title: "Dériver" }, maths.id), { due_on: "2026-10-18", assigned_at: ago(1) })
      await assign(classroom, await exercise({ title: "Dissertation" }, french.id), OVERDUE)
      const titles = (result: Overview) => result.assignments.map((row) => row.exerciseTitle)

      const [mine, team] = [await overviewOf(classroom, { teacherId }), await overviewOf(classroom)]
      expect([titles(mine), mine.lateTotal, mine.upToDateTotal, sole(mine).lateCount]).toEqual([["Dériver"], 0, 1, 0])
      expect([titles(team), team.lateTotal, sole(team).lateCount]).toEqual([["Dissertation", "Dériver"], 1, 1])
      expect(titles(await overviewOf(classroom, { teacherId: await teacher(classroom, [french.id]) }))).toEqual(["Dissertation"])

      const total = async (state: string, input: object = {}) => (await overviewOf(classroom, { state, ...input })).studentsTotal
      expect([await total("late", { teacherId }), await total("up_to_date", { teacherId })]).toEqual([0, 1])
      expect([await total("late"), await total("up_to_date")]).toEqual([1, 0])
    }),
  )

  it(
    "la dernière session d'un élève ne vient que des matières de l'enseignant ; l'équipe voit la dernière de toutes",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const [maths, french, history] = [await material("Mathématiques"), await material("Français"), await material("Histoire")]
      const { id } = await student(classroom)
      const mine = await completed(id, { exercise_id: (await exercise({}, maths.id)).id, score_percent: 60, completed_at: ago(3) })
      const other = await completed(id, { exercise_id: (await exercise({}, french.id)).id, score_percent: 90, completed_at: ago(1) })
      const last = async (teacherId: number | null) => {
        const row = sole(await overviewOf(classroom, { teacherId }))
        return [row.lastScorePercent, row.lastSessionPublicId]
      }

      expect(await last(await teacher(classroom, [maths.id]))).toEqual([60, mine.public_id])
      expect(await last(null)).toEqual([90, other.public_id])
      expect(await last(await teacher(classroom, [history.id]))).toEqual([null, null])
    }),
  )

  it(
    "un enseignant sans matière dans l'établissement ne lit aucun devoir (option prudente)",
    inRollback(async () => {
      const classroom = await create("classrooms")
      await assign(classroom, await exercise(), OVERDUE)
      await roster(classroom, 1)
      const stranger = await teacher(classroom, [(await material("Histoire")).id])

      expect((await overviewOf(classroom, { teacherId: stranger })).noMaterial).toBe(false)
      expect((await overviewOf(classroom)).noMaterial).toBe(false)
      expect(await overviewOf(classroom, { teacherId: await teacher(classroom, []) })).toMatchObject({
        assignments: [],
        lateTotal: null,
        noMaterial: true,
      })
    }),
  )

  it(
    "CA-I3 : « en retard » compte les exercices échus que l'élève n'a pas faits, sans échéance jamais",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const past = { due_on: "2026-10-10", assigned_at: october(9, 8) }
      const doneLate = await assign(classroom, await exercise(), past)
      await assign(classroom, await exercise(), past)
      await assign(classroom, await exercise())
      const future = await assign(classroom, await exercise(), { due_on: "2026-10-16", assigned_at: october(15, 8) })
      const [busy, idle] = [await student(classroom), await student(classroom)]
      for (const row of [doneLate, future])
        await handIn(busy.id, row, { score_percent: 60, completed_at: october(13), started_at: october(13) })

      const rows = new Map(studentsOf(await overviewOf(classroom, { today: TODAY })).map((row) => [row.publicId, row]))
      expect(rows.get(busy.public_id)).toMatchObject({ doneCount: 2, lateCount: 1, assignedCount: 4 })
      expect(rows.get(idle.public_id)).toMatchObject({ doneCount: 0, lateCount: 2, assignedCount: 4 })
    }),
  )
})

describe("ClassroomOverviewQuery : note et badge de classe", () => {
  const byId = async (classroom: Classroom) => new Map(studentsOf(await overviewOf(classroom)).map((row) => [row.publicId, row]))

  it(
    "CL-15 : la note est la moyenne sur 20 des meilleurs scores aux exercices assignés à la classe, remédiation comprise",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const { graded, at } = gradebook(classroom)
      const awa = await graded([40, 60])
      const [first, second] = [await at(0), await at(1)]
      await handIn(awa.id, first, { score_percent: 20 })
      await create("exercise_sessions", { student_id: awa.id, exercise_id: first.assignable_id, classroom_assignment_id: first.id })
      await completed(awa.id)
      await handIn(awa.id, await assign(classroom, await exercise(), { status: "archived", archived_at: NOW }))
      await handIn(awa.id, await assign(await create("classrooms"), { id: first.assignable_id }))
      const gap = await create("knowledge_gaps", { student_id: awa.id })
      await handIn(awa.id, second, { score_percent: 80, kind: "remediation", knowledge_gap_id: gap.id })

      // (40 + 80) / 2 = 60 % : 12 sur 20.
      expect(sole(await overviewOf(classroom))).toMatchObject({ publicId: awa.public_id, grade: 12 })
    }),
  )

  it(
    "CL-15 : la moyenne non entière s'arrondit comme la note affichée (52,5 % : 11 sur 20)",
    inRollback(async () => {
      const classroom = await create("classrooms")
      await gradebook(classroom).graded([50, 55])
      expect(sole(await overviewOf(classroom)).grade).toBe(11)
    }),
  )

  it(
    "CA-I2 : chaque élève porte son badge de classe, ses faits et le nombre d'exercices assignés",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const { graded } = gradebook(classroom)
      const cases = [
        [await graded([100, 100]), "diamond", 2],
        [await graded([100, 98]), "gold", 2],
        [await graded([85, 75]), "gold", 2],
        [await graded([75, 70]), "silver", 2],
        [await graded([55]), "bronze", 1],
        [await graded([30]), "bronze", 1],
        [await graded([100]), "diamond", 1],
        [await student(classroom), null, 0],
      ] as const

      const rows = await byId(classroom)
      for (const [user, badge, doneCount] of cases) expect(rows.get(user.public_id)).toMatchObject({ badge, doneCount, assignedCount: 2 })
    }),
  )

  it(
    "médailles : copies vides seulement → « Pas encore » et filtre none ; médaille d'ailleurs ignorée ; 30 % répondu → Bronze",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const { graded, at } = gradebook(classroom)
      const answered = await graded([30])
      const blank = await graded([0], "Vide", { blank: true })
      const elsewhere = await graded([0], "Ailleurs", { blank: true })
      const other = await create("classrooms", { school_id: classroom.school_id })
      await create("classroom_students", { classroom_id: other.id, student_id: elsewhere.id })
      const there = await assign(other, { id: (await at(0)).assignable_id })
      await recordMedal(await handIn(elsewhere.id, there, { score_percent: 85 }))

      const rows = await byId(classroom)
      expect([answered, blank, elsewhere].map((user) => rows.get(user.public_id)).map((row) => [row?.badge, row?.grade])).toEqual([
        ["bronze", 6],
        [null, 0],
        [null, 0],
      ])
      expect(ids(await overviewOf(classroom, { badge: "bronze" }))).toEqual([answered.public_id])
      expect(ids(await overviewOf(classroom, { badge: "none" })).sort()).toEqual([blank.public_id, elsewhere.public_id].sort())
    }),
  )

  it(
    "CA-I2 : le filtre garde les élèves du badge ; « none » ceux sans exercice fait ; inconnu vaut « Tous » ; il se combine à la recherche",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const { graded } = gradebook(classroom)
      const gold = await graded([90], "Koné")
      await graded([60], "Koné")
      await graded([30], "Bas")
      const nothing = await student(classroom, { first_name: "Rien", last_name: "Yao" })
      await graded([90], "Awa")
      const read = async (input: object) => {
        const result = await overviewOf(classroom, input)
        return [result.studentsTotal, result.badgeFilter]
      }

      expect(ids(await overviewOf(classroom, { badge: "gold", search: "kon" }))).toEqual([gold.public_id])
      expect(ids(await overviewOf(classroom, { badge: "none" }))).toEqual([nothing.public_id])
      expect(await read({ badge: "gold" })).toEqual([2, "gold"])
      expect(await read({ badge: "gold", search: "kon" })).toEqual([1, "gold"])
      expect(await read({ badge: "bronze" })).toEqual([2, "bronze"])
      expect(await read({ badge: "diamond" })).toEqual([0, "diamond"])
      expect(await read({ search: "kon" })).toEqual([2, null])
      expect(await read({ badge: "platine" })).toEqual([5, null])
    }),
  )

  it(
    "CL-15 : le nombre de requêtes ne dépend ni du filtre, ni de l'effectif",
    inRollback(async () => {
      const classroom = await create("classrooms")
      const { graded, at } = gradebook(classroom)
      await at(0)
      await roster(classroom, 8)
      const first = await countQueries(() => overviewOf(classroom, { today: TODAY }))
      await graded([50, 70])
      await graded([90])
      expect(await countQueries(() => overviewOf(classroom, { today: TODAY, badge: "gold" }))).toBe(first)
    }),
  )
})
