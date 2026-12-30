import { create } from "@lnclass/db/testing"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { expect } from "vitest"
import { ComprehensionDetailQuery } from "#server/infrastructure/assessment/queries/comprehension-detail-query.ts"
import { AssignmentFollowUpQuery } from "#server/infrastructure/classroom/queries/assignment-follow-up-query.ts"
import { StudentFileQuery } from "#server/infrastructure/classroom/queries/student-file-query.ts"
import { attempt, badge, done, gap, leave, queriesOf, recordMedal, session, update } from "../../assessment/queries/support.ts"
import { createClassroom, createEssential, defined, exerciseOf, lessonWide } from "../../catalog/queries/support.ts"
import { ago, assign, createCourse, createMaterial, databaseAt, on, setMaterials, teacherOf, test } from "./reads-support.ts"

databaseAt("2026-10-15T10:00:00Z")

const TODAY = "2026-10-15"
type Id = { id: number }
type Pupil = Id & { public_id: string }
type Assigned = Id & { public_id: string; assignable_id: number }
const october = (day: number, hour = 10, minute = 0) => new Date(Date.UTC(2026, 9, day, hour, minute))
const tiers = (given: object = {}) => ({ bronze: 0, silver: 0, gold: 0, diamond: 0, ...given })

async function setup() {
  const school = await create("schools", { name: "Lycée Classique d'Abidjan" })
  const classroom = await createClassroom({ school_id: school.id, name: "3ème B" })
  const course = await createCourse({ material: await createMaterial("SVT") })
  const essential = await createEssential(course)
  const pupil = async (user: object = {}, membership: object = {}, inside: Id = classroom) => {
    const student = await create("users", user)
    await create("classroom_students", {
      classroom_id: inside.id,
      student_id: student.id,
      primary: true,
      joined_at: new Date(),
      ...membership,
    })
    return student
  }
  const joined_at = new Date("2026-09-14T08:00:00Z")
  const awa = await pupil({ first_name: "Awa", last_name: "Bamba", contact: "0712345604" }, { joined_at })
  const read = ({ public_id }: Pupil = awa, inside: Pupil = classroom, teacherId: number | null = null) =>
    new StudentFileQuery().call({ classroomPublicId: inside.public_id, studentPublicId: public_id, today: TODAY, teacherId })
  const file = async (...args: Parameters<typeof read>) => defined(await read(...args))
  /** blank : une copie sans aucune réponse, dont la clôture n'écrit pas de médaille. */
  const handIn = async (
    row: Assigned,
    score: number,
    at: Date,
    { by = awa as Id, blank = false, knowledge_gap_id = null as number | null } = {},
  ) => {
    const started_at = new Date(at.getTime() - 600_000)
    const copy = await done(by.id, row.assignable_id, score, {
      classroom_assignment_id: row.id,
      started_at,
      completed_at: at,
      knowledge_gap_id,
    })
    if (blank) return copy
    await attempt(copy)
    return recordMedal(copy)
  }
  let number = 0
  const alone = async (score: number, started_at: Date, given: { by?: Id; knowledge_gap_id?: number } = {}) => {
    const { by = awa, ...rest } = given
    const exercise = await exerciseOf(essential, { title: `Seul ${++number}` })
    return done(by.id, exercise.id, score, { started_at, completed_at: new Date(started_at.getTime() + 600_000), ...rest })
  }
  return {
    school,
    classroom,
    course,
    essential,
    awa,
    pupil,
    read,
    file,
    handIn,
    alone,
    assigned: async (title: string, due_on: CalendarDate | null = null, inside: Id = classroom) =>
      assign(inside, await exerciseOf(essential, { title }), { due_on }),
  }
}

test("l'enseignant ne lit que les devoirs des matières qu'il déclare dans l'établissement de la classe", async () => {
  const { school, classroom, awa, file } = await setup()
  const [maths, french] = [await createMaterial("Mathématiques"), await createMaterial("Français")]
  const teacher = await teacherOf({ school, materials: [maths], classrooms: [classroom] })
  for (const [title, material] of [
    ["Fractions", maths],
    ["Dictée", french],
  ] as const)
    await assign(classroom, await lessonWide(await createCourse({ material }), { title }))
  await setMaterials(teacher, await create("schools"), [french])

  const filtered = await file(awa, classroom, teacher.id)
  expect(filtered.assignments.map(({ exerciseTitle }) => exerciseTitle)).toEqual(["Fractions"])
  expect(filtered.counts.assigned).toBe(1)
  expect((await file()).counts.assigned).toBe(2)
})

test("sans devoir : zéro partout, et les limites de « fait seul »", async () => {
  const { awa, file } = await setup()
  expect(await file()).toEqual({
    student: {
      publicId: awa.public_id,
      displayName: "Awa Bamba",
      contact: "07 •• •• •• 04",
      photoVersion: null,
      joinedAt: new Date("2026-09-14T08:00:00Z"),
      joinedVia: "standard",
      newcomer: false,
    },
    counts: { done: 0, late: 0, pending: 0, assigned: 0 },
    badgeCounts: tiers(),
    assignments: [],
    selfPractice: [],
    selfPracticeTotal: 0,
    classGrade: null,
    classBadge: null,
  })
  expect([StudentFileQuery.SELF_PRACTICE_DAYS, StudentFileQuery.SELF_PRACTICE_LIMIT]).toEqual([30, 20])
})

test("un nouvel arrivé par le lien ; le numéro entier ne sort jamais", async () => {
  const { pupil, file } = await setup()
  expect(JSON.stringify(await file())).not.toContain("0712345604")
  expect((await file(await pupil({}, { joined_via: "link", joined_at: ago(2) }))).student).toMatchObject({
    joinedVia: "link",
    newcomer: true,
  })
})

test("la note et la médaille de la classe : la moyenne des meilleurs scores sur 20", async () => {
  const { assigned, handIn, file } = await setup()
  await handIn(await assigned("Un", "2026-10-08"), 75, october(7, 9))
  await handIn(await assigned("Deux", "2026-10-09"), 85, october(8, 9))
  await assigned("Trois")
  expect(await file()).toMatchObject({ classGrade: 16, classBadge: "gold" })
})

test("diamant quand tout est parfait, bronze à 55 %, bronze encore à 30 %", async () => {
  const { pupil, assigned, handIn, file } = await setup()
  const row = await assigned("Un")
  for (const [score, classGrade, classBadge] of [
    [100, 20, "diamond"],
    [55, 11, "bronze"],
    [30, 6, "bronze"],
  ] as const) {
    const by = await pupil()
    await handIn(row, score, october(7, 9), { by })
    expect(await file(by)).toMatchObject({ classGrade, classBadge })
  }
})

test("des copies vides seulement : une note, aucune médaille ; une réponse donnée fait passer Bronze", async () => {
  const { assigned, handIn, file } = await setup()
  const row = await assigned("Un")
  await handIn(row, 0, october(7, 9), { blank: true })
  expect(await file()).toMatchObject({ classGrade: 0, classBadge: null, badgeCounts: tiers(), assignments: [{ medal: null }] })
  await handIn(row, 30, october(8, 9))
  expect(await file()).toMatchObject({ classGrade: 6, classBadge: "bronze", assignments: [{ medal: "bronze" }] })
})

test("trois devoirs : fait à temps avec progrès, en retard, pas fait à échéance passée", async () => {
  const { awa, assigned, handIn, file } = await setup()
  const first = await assigned("Les fractions", "2026-10-08")
  const second = await assigned("La méiose", "2026-10-09")
  const third = await assigned("Les volcans", "2026-10-10")
  await handIn(first, 30, october(7))
  const best = await handIn(first, 90, october(8, 18))
  const late = await handIn(second, 60, october(12))
  await session(awa.id, third.assignable_id, { classroom_assignment_id: third.id })

  const { counts, assignments } = await file()
  const svt = { materialName: "SVT", materialCategory: "science" }
  const undone = { doneOn: null, best: null, category: null, trend: null, sessionsCount: null, bestSessionPublicId: null, medal: null }
  expect(counts).toEqual({ done: 2, late: 1, pending: 1, assigned: 3 })
  expect(assignments).toEqual([
    {
      publicId: first.public_id,
      exerciseTitle: "Les fractions",
      ...svt,
      dueOn: "2026-10-08",
      status: "done",
      doneOn: "2026-10-07",
      best: 90,
      category: "acquired",
      trend: "progress",
      sessionsCount: 2,
      bestSessionPublicId: best.public_id,
      medal: "gold",
    },
    {
      publicId: second.public_id,
      exerciseTitle: "La méiose",
      ...svt,
      dueOn: "2026-10-09",
      status: "late",
      doneOn: "2026-10-12",
      best: 60,
      category: "fragile",
      trend: null,
      sessionsCount: 1,
      bestSessionPublicId: late.public_id,
      medal: "bronze",
    },
    { publicId: third.public_id, exerciseTitle: "Les volcans", ...svt, dueOn: "2026-10-10", status: "overdue", ...undone },
  ])
})

test("rendu le jour de l'échéance : fait ; le lendemain : en retard", async () => {
  const { assigned, handIn, file } = await setup()
  await handIn(await assigned("Le jour même", "2026-10-14"), 80, october(14, 23, 50))
  await handIn(await assigned("Le lendemain", "2026-10-14"), 80, october(15, 0, 5))
  expect(new Map((await file()).assignments.map(({ exerciseTitle, status }) => [exerciseTitle, status]))).toEqual(
    new Map([
      ["Le jour même", "done"],
      ["Le lendemain", "late"],
    ]),
  )
})

test("pas fait : en attente avant l'échéance ou sans elle ; dû aujourd'hui n'est pas en retard", async () => {
  const { assigned, file } = await setup()
  const [future, today, undated] = [
    await assigned("Demain", addDays(TODAY, 1)),
    await assigned("Ce jour", TODAY),
    await assigned("Sans date"),
  ]
  const { counts, assignments } = await file()
  expect(assignments.map(({ publicId, status }) => [publicId, status])).toEqual(
    [today, future, undated].map(({ public_id }) => [public_id, "pending"]),
  )
  expect(counts).toEqual({ done: 0, late: 0, pending: 3, assigned: 3 })
})

test("seules comptent les sessions du devoir : ni d'une autre classe, ni seul, ni d'un devoir retiré", async () => {
  const { school, awa, essential, classroom, assigned, file } = await setup()
  const row = await assigned("X")
  const other = await assign(await createClassroom({ school_id: school.id }), { id: row.assignable_id })
  await done(awa.id, row.assignable_id, 100, { classroom_assignment_id: other.id })
  await done(awa.id, row.assignable_id, 100)
  await assign(classroom, await exerciseOf(essential, { title: "Retiré" }), { status: "archived" })

  const { counts, assignments } = await file()
  expect(assignments).toMatchObject([{ exerciseTitle: "X", status: "pending", best: null }])
  expect(counts).toEqual({ done: 0, late: 0, pending: 1, assigned: 1 })
})

test("une remédiation sur l'exercice assigné, c'est le faire : 25 puis 75 : acquis, en progrès, 2 sessions", async () => {
  const { awa, essential, assigned, handIn, file } = await setup()
  const row = await assigned("Les fractions")
  await handIn(row, 25, october(7))
  await handIn(row, 75, october(8), { knowledge_gap_id: (await gap(awa.id, essential.id)).id })
  expect((await file()).assignments).toMatchObject([
    { status: "done", best: 75, category: "acquired", trend: "progress", sessionsCount: 2 },
  ])
})

test("la même réponse que la page de suivi pour le même élève et le même devoir", async () => {
  const { classroom, awa, assigned, handIn, file } = await setup()
  const row = await assigned("Les fractions", "2026-10-08")
  await handIn(row, 40, october(9))
  await handIn(row, 65, october(10))
  const followUp = await new AssignmentFollowUpQuery().call({ classroomPublicId: classroom.public_id, publicId: row.public_id })
  const ids = { classroomPublicId: classroom.public_id, assignmentPublicId: row.public_id }
  const detail = await new ComprehensionDetailQuery().call({ ...ids, badge: null })

  const own = defined((await file()).assignments[0])
  expect(followUp?.lateStudents).toMatchObject([{ publicId: awa.public_id, doneOn: own.doneOn }])
  expect(detail?.students).toMatchObject([{ publicId: awa.public_id, best: 65 }])
  expect(own).toMatchObject({ status: "late", best: 65, category: "fragile", trend: "progress" })
})

test("les médailles de la classe par palier : ni une copie vide, ni une médaille gagnée ailleurs", async () => {
  const { awa, essential, assigned, handIn, file } = await setup()
  const rows = []
  for (const title of ["Un", "Deux", "Trois", "Quatre"]) rows.push(await assigned(title))
  for (const [index, score] of [100, 50, 30].entries()) await handIn(defined(rows[index]), score, october(1 + index))
  await handIn(defined(rows[3]), 0, october(5), { blank: true })
  await badge(await done(awa.id, (await exerciseOf(essential)).id, 100), "gold")

  const result = await file()
  expect(result.badgeCounts).toEqual(tiers({ bronze: 2, diamond: 1 }))
  // Le devoir le plus récent d'abord.
  expect(result.assignments.map(({ medal }) => medal)).toEqual([null, "bronze", "bronze", "diamond"])
})

test("un élève de deux classes : l'or gagné par l'autre classe ne se lit jamais ici", async () => {
  const { school, awa, assigned, handIn, file } = await setup()
  const other = await createClassroom({ school_id: school.id })
  await create("classroom_students", { classroom_id: other.id, student_id: awa.id, primary: false })
  const here = await assigned("Commun")
  await handIn(await assign(other, { id: here.assignable_id }), 85, october(6))
  expect(await file()).toMatchObject({ badgeCounts: tiers(), classBadge: null })

  await handIn(here, 40, october(7), { blank: true })
  expect(await file()).toMatchObject({ badgeCounts: tiers(), classGrade: 8, classBadge: null, assignments: [{ medal: null }] })
  await handIn(here, 40, october(8))
  expect(await file()).toMatchObject({ badgeCounts: tiers({ bronze: 1 }), classBadge: "bronze", assignments: [{ medal: "bronze" }] })
  expect((await file(awa, other)).badgeCounts).toEqual(tiers({ gold: 1 }))
})

test("fait seul sur 30 jours, aujourd'hui compris : terminé, standard, sans devoir ; le plus récent d'abord", async () => {
  const { awa, essential, pupil, assigned, handIn, alone, file } = await setup()
  const recent = await alone(75, october(12, 9))
  const edge = await alone(50, new Date("2026-09-16T00:05:00Z"))
  await alone(90, new Date("2026-09-15T23:50:00Z"))
  await session(awa.id, (await exerciseOf(essential)).id, { started_at: ago(1) })
  await alone(80, ago(2), { knowledge_gap_id: (await gap(awa.id, essential.id, { source_session_id: recent.id })).id })
  await handIn(await assigned("Assigné"), 100, ago(1))
  await alone(60, ago(1), { by: await pupil() })

  const { selfPractice, selfPracticeTotal } = await file()
  expect(selfPractice.map(({ sessionPublicId }) => sessionPublicId)).toEqual([recent.public_id, edge.public_id])
  expect(selfPracticeTotal).toBe(2)
  expect(selfPractice[0]).toEqual({
    sessionPublicId: recent.public_id,
    exerciseTitle: "Seul 1",
    materialName: "SVT",
    materialCategory: "science",
    scorePercent: 75,
    completedAt: recent.completed_at,
    medal: null,
  })
})

test("fait seul : la médaille de chaque session, rien pour une copie vide", async () => {
  const { alone, file } = await setup()
  const silver = await alone(75, ago(1))
  await alone(0, ago(2))
  await attempt(silver)
  expect((await file()).selfPractice.map(({ scorePercent, medal }) => [scorePercent, medal])).toEqual([
    [75, "silver"],
    [0, null],
  ])
})

test("fait seul : vingt lignes au plus, les plus récentes, et le total", async () => {
  const { alone, file } = await setup()
  for (let index = 0; index < 21; index++) await alone(70, october(1, 8 + index))
  const { selfPractice, selfPracticeTotal } = await file()
  expect(selfPractice.map(({ exerciseTitle }) => exerciseTitle)).toEqual(Array.from({ length: 20 }, (_, index) => `Seul ${21 - index}`))
  expect(selfPracticeTotal).toBe(21)
})

test("aucune fiche : élève parti, anonymisé, d'une autre classe ou inconnu ; classe inconnue", async () => {
  const { school, classroom, awa, pupil, read } = await setup()
  const [left, anonymized] = [await pupil(), await pupil()]
  await leave(left.id)
  await update("users", anonymized.id, { anonymized_at: new Date() })
  const elsewhere = await pupil({}, {}, await createClassroom({ school_id: school.id }))
  for (const each of [left, anonymized, elsewhere, { id: 0, public_id: "inconnu" }]) expect(await read(each)).toBeNull()
  expect(await read(awa, { ...classroom, public_id: "inconnue" })).toBeNull()
})

test("un nombre fixe de requêtes, quel que soit le nombre de devoirs", async () => {
  const { assigned, handIn, alone, file } = await setup()
  await handIn(await assigned("Un", "2026-10-08"), 50, october(9))
  await alone(70, ago(1))
  const few = await queriesOf(file)
  for (let index = 0; index < 9; index++) {
    const row = await assigned(`Encore ${index}`, index % 2 === 0 ? "2026-10-08" : null)
    if (index < 6) await handIn(row, 40 + index * 5, october(9, 11 + index))
  }
  await alone(80, ago(2))
  const many = await queriesOf(file)
  expect(many.statements).toHaveLength(few.statements.length)
  expect(many.result.counts.assigned).toBe(10)
})

test("un exercice terminé de toute la leçon paraît dans « fait seul », sans notion", async () => {
  const { awa, course, file } = await setup()
  const wide = await lessonWide(course, { title: "Bilan de la leçon" })
  const copy = await done(awa.id, wide.id, 80, { started_at: on("2026-10-12", 9), completed_at: october(12, 9, 10) })
  expect((await file()).selfPractice).toMatchObject([
    { sessionPublicId: copy.public_id, exerciseTitle: "Bilan de la leçon", scorePercent: 80 },
  ])
})
