import {
  type AnswersTable,
  type ClassroomsTable,
  type CoursesTable,
  db,
  type EssentialsTable,
  type ExerciseSessionsTable,
  type ExercisesTable,
  jsonb,
  type QuestionsTable,
  sql,
  type UsersTable,
} from "@lnclass/db"
import { create, nextNumber } from "@lnclass/db/testing"
import { LevelAudience, type LevelPair } from "@lnclass/domain/catalog/entities/level-audience"
import { parameterize } from "@lnclass/domain/catalog/entities/ruby-text"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { Insertable, Selectable } from "kysely"
import pg from "pg"
import { vi } from "vitest"

type Attributes<T> = Partial<Insertable<T>>
type Id = { id: number }
export type CourseRow = Selectable<CoursesTable>
export type EssentialRow = Selectable<EssentialsTable>
export type ExerciseRow = Selectable<ExercisesTable>

const HOUR = 3_600_000
export const now = new Date()
export const hoursAgo = (hours: number): Date => new Date(now.getTime() - hours * HOUR)
export const daysAgo = (days: number): Date => hoursAgo(24 * days)
export const schoolYear = SchoolYear.current(toCalendarDate(now))
export const lastSchoolYear = SchoolYear.current(toCalendarDate(daysAgo(365)))

/** Statut et dates bougent ensemble sur chaque contenu (ADR-0035). */
export const publication = (status: string) => ({
  status,
  published_at: status === "draft" ? null : now,
  archived_at: status === "archived" ? now : null,
})

export const actor = (role: string, userId = 1): Actor => new Actor({ userId, role, teamRole: role === "team" ? "admin" : null })
export const audienceOf = (...pairs: LevelPair[]): LevelAudience => new LevelAudience({ pairs })

export const createLevel = (name = `Niveau ${nextNumber()}`, position = 100 + nextNumber(), cycle = "second") =>
  create("levels", { name, slug: parameterize(name), position, cycle })
export const createSeries = (name = `S${nextNumber()}`) => create("series", { name, slug: parameterize(name) })
export const linkLevelSeries = (level: Id, series: Id) => create("level_series", { level_id: level.id, series_id: series.id })

const PROGRAM = ["mathematiques", "physique-chimie", "svt", "francais", "histoire-geographie", "edhc", "philosophie"]
/** position : le rang du programme (ADR-0090 §4.2), null pour toute autre matière. */
export function createMaterial(name = `Matière ${nextNumber()}`, given: { category?: string; shortname?: string; position?: number } = {}) {
  const slug = parameterize(name)
  const rank = PROGRAM.indexOf(slug) + 1
  return create("materials", { name, slug, category: "science", shortname: `M${nextNumber()}`, position: rank || null, ...given })
}

const LEVELS = ["6ème", "5ème", "4ème", "3ème", "2nde", "1ère", "Tle"]
const SERIES_BY_LEVEL: Record<string, string[]> = { "2nde": ["A", "C"], "1ère": ["A1", "A2", "C", "D"], Tle: ["A1", "A2", "C", "D"] }
const MATERIALS = [
  ["Mathématiques", "science"],
  ["Physique-Chimie", "science"],
  ["SVT", "science"],
  ["Français", "literature"],
  ["Histoire-Géographie", "literature"],
  ["Philosophie", "literature"],
] as const

/** Le référentiel de départ (ADR-0034), par slug. */
export async function seedReferential() {
  const levels = new Map<string, Awaited<ReturnType<typeof createLevel>>>()
  const series = new Map<string, Awaited<ReturnType<typeof createSeries>>>()
  const materials = new Map<string, Awaited<ReturnType<typeof createMaterial>>>()
  for (const name of new Set(Object.values(SERIES_BY_LEVEL).flat())) series.set(parameterize(name), await createSeries(name))
  for (const [index, name] of LEVELS.entries()) {
    const level = await createLevel(name, index + 1, index < 4 ? "first" : "second")
    levels.set(level.slug, level)
    for (const linked of SERIES_BY_LEVEL[name] ?? []) await linkLevelSeries(level, fetch(series, parameterize(linked)))
  }
  for (const [name, category] of MATERIALS) materials.set(parameterize(name), await createMaterial(name, { category }))
  return { levels, series, materials }
}

export function fetch<V>(map: Map<string, V>, key: string): V {
  const value = map.get(key)
  if (value === undefined) throw new Error(`absent du référentiel : ${key}`)
  return value
}

export function defined<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("valeur attendue, absente")
  return value
}

const freeSlug = async (table: "courses" | "essentials", name: string): Promise<string> => {
  const slug = parameterize(name)
  const taken = await db().selectFrom(table).where("slug", "=", slug).select("id").executeTakeFirst()
  return taken ? `${slug}-${nextNumber()}` : slug
}

type CourseAttributes = Omit<Attributes<CoursesTable>, "figures"> & { level?: Id; material?: Id; series?: Id | null; figures?: unknown[] }
export async function createCourse({ level, material, series, figures = [], ...given }: CourseAttributes = {}): Promise<CourseRow> {
  const name = given.name ?? `Cours ${nextNumber()}`
  return create("courses", {
    name,
    slug: await freeSlug("courses", name),
    level_id: (level ?? (await createLevel())).id,
    material_id: (material ?? (await createMaterial())).id,
    series_id: series?.id ?? null,
    figures: jsonb(figures),
    ...publication(given.status ?? "published"),
    ...given,
  })
}

const nextPosition = async (table: "essentials" | "exercises" | "subjects", courseId: number): Promise<number> => {
  const row = await db()
    .selectFrom(table)
    .where("course_id", "=", courseId)
    .select((eb) => eb.fn.max<number | null>("position").as("last"))
    .executeTakeFirst()
  return (row?.last ?? 0) + 1
}

type EssentialAttributes = Omit<Attributes<EssentialsTable>, "sheet"> & { sheet?: Record<string, unknown> }
export async function createEssential(course: Id, { sheet = {}, ...given }: EssentialAttributes = {}): Promise<EssentialRow> {
  const name = given.name ?? `Fiche ${nextNumber()}`
  return create("essentials", {
    course_id: course.id,
    name,
    slug: await freeSlug("essentials", name),
    position: given.position ?? (await nextPosition("essentials", course.id)),
    sheet: jsonb(sheet),
    ...publication(given.status ?? "published"),
    ...given,
  })
}

export const createSubject = async (course: Id, title: string, notions: string) =>
  create("subjects", { course_id: course.id, title, notions, position: await nextPosition("subjects", course.id) })

type ExerciseAttributes = Attributes<ExercisesTable> & { questions?: number }
/** Chaque question par défaut : un choix parmi quatre propositions, la première juste. */
export async function createExercise(owner: { course_id: number }, { questions = 2, ...given }: ExerciseAttributes = {}) {
  const exercise = await create("exercises", {
    course_id: owner.course_id,
    title: `Exercice ${nextNumber()}`,
    position: given.position ?? (await nextPosition("exercises", owner.course_id)),
    ...publication(given.status ?? "published"),
    ...given,
  })
  for (let index = 1; index <= questions; index++) {
    await createQuestion(exercise, "single_choice", ["Proposition 1", "Proposition 2", "Proposition 3", "Proposition 4"], {
      position: index,
      content: `<p>Question ${index}</p>`,
      right: 1,
    })
  }
  return exercise
}
/** Un exercice d'une notion. */
export const exerciseOf = (essential: EssentialRow, given: ExerciseAttributes = {}) =>
  createExercise(essential, { essential_id: essential.id, ...given })
/** Un exercice de toute la leçon : pas de notion. */
export const lessonWide = (course: Id, given: ExerciseAttributes = {}) => createExercise({ course_id: course.id }, given)

type QuestionAttributes = Attributes<QuestionsTable> & { right?: number }
/** answers : des textes, ou [gauche, droite] pour relier ; right : les premières sont justes (toutes par défaut). */
export async function createQuestion(
  exercise: Id,
  question_type: string,
  answers: (string | [string, string])[],
  { right = answers.length, ...given }: QuestionAttributes = {},
) {
  const { count } = await db()
    .selectFrom("questions")
    .where("exercise_id", "=", exercise.id)
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow()
  const question = await create("questions", {
    exercise_id: exercise.id,
    position: count + 1,
    content: "Question",
    question_type,
    ...given,
  })
  const rows: Selectable<AnswersTable>[] = []
  for (const [index, answer] of answers.entries()) {
    const [content, match_content] = typeof answer === "string" ? [answer, null] : answer
    rows.push(
      await create("answers", { question_id: question.id, position: index + 1, content, match_content, correct: index < right, blank: 0 }),
    )
  }
  return { ...question, answers: rows }
}

export const createStudent = (given: Attributes<UsersTable> = {}) => create("users", { role: "student", ...given })

export async function createSession(student: Id, exercise: Id, given: Attributes<ExerciseSessionsTable> = {}) {
  const isCompleted = given.status === "completed"
  return create("exercise_sessions", {
    student_id: student.id,
    exercise_id: exercise.id,
    kind: "standard",
    status: "started",
    question_count: 2,
    answered_count: isCompleted ? 2 : 0,
    correct_count: isCompleted ? 2 : 0,
    progress_percent: isCompleted ? 100 : 0,
    score_percent: isCompleted ? 100 : null,
    started_at: hoursAgo(24 * 30),
    completed_at: isCompleted ? now : null,
    ...given,
  })
}

export const createClassroom = (given: Attributes<ClassroomsTable> = {}) => create("classrooms", { school_year: schoolYear, ...given })

export const joinClassroom = (classroom: Id, student: Id, given: Record<string, unknown> = {}) =>
  create("classroom_students", { classroom_id: classroom.id, student_id: student.id, primary: false, joined_at: now, ...given })

export const assign = (classroom: Id, exercise: Id, teacher?: Id) =>
  create("classroom_assignments", {
    classroom_id: classroom.id,
    assignable_type: "Exercise",
    assignable_id: exercise.id,
    status: "active",
    assigned_at: hoursAgo(48),
    ...(teacher ? { assigned_by_id: teacher.id } : {}),
  })

/** Un enseignant d'un établissement, avec ses matières dans l'ordre et ses classes. */
export async function createTeacher(school: Id, { materials = [], classrooms = [] }: { materials?: Id[]; classrooms?: Id[] } = {}) {
  const teacher = await create("users", { role: "teacher" })
  await joinSchool(teacher, school, materials)
  for (const classroom of classrooms) await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: classroom.id })
  return teacher
}

export async function joinSchool(teacher: Id, school: Id, materials: Id[] = []): Promise<void> {
  const membership = { teacher_id: teacher.id, school_id: school.id }
  await create("teacher_schools", membership)
  for (const material of materials) await create("teacher_school_materials", { ...membership, material_id: material.id })
}

/** Le barème pris du référentiel en base, comme au déploiement (ADR-0058) : établissements publics. */
export async function seedClassroomPlan(): Promise<void> {
  await sql`INSERT INTO classroom_plan_entries (school_type, level_id, series_id, count, created_at, updated_at)
    SELECT 'public', levels.id, NULL::bigint, plan.count, now(), now()
      FROM (VALUES ('6eme', 4), ('5eme', 4), ('4eme', 10), ('3eme', 10)) plan(level, count) JOIN levels ON levels.slug = plan.level
    UNION ALL
    SELECT 'public', levels.id, series.id, plan.count, now(), now()
      FROM (VALUES ('2nde', 'a', 6), ('2nde', 'c', 6), ('1ere', 'a1', 6), ('1ere', 'a2', 6), ('1ere', 'c', 6), ('1ere', 'd', 6),
                   ('tle', 'c', 2), ('tle', 'd', 6), ('tle', 'a1', 3), ('tle', 'a2', 2)) plan(level, series, count)
      JOIN levels ON levels.slug = plan.level JOIN series ON series.slug = plan.series`.execute(db())
}

/** Le nombre de requêtes SQL d'un bloc. */
export async function countQueries(block: () => Promise<unknown>): Promise<number> {
  const spy = vi.spyOn(pg.Client.prototype, "query")
  try {
    await block()
    return spy.mock.calls.length
  } finally {
    spy.mockRestore()
  }
}

export const slugs = (rows: { slug: string }[]): string[] => rows.map(({ slug }) => slug)

const FIGURE_POINTS = [
  { id: "A", x: 0, y: 0 },
  { id: "B", x: 8, y: 0, label: "B" },
  { id: "C", x: 0, y: 6 },
]
export const revisionFigure = {
  key: "triangle-thales",
  kind: "geometry",
  description: "Un triangle coupé par une droite parallèle à l'un de ses côtés.",
  params: { points: FIGURE_POINTS, segments: [["A", "B"]] },
  controls: [],
}

/** Une fiche de notion au gabarit des quatre blocs, 48 mots comptés par la coupe. */
export const revisionSheet = (given: Record<string, unknown> = {}) => ({
  remember: "Pour $a \\geq 0$ et $b \\geq 0$ : $\\sqrt{a \\times b} = \\sqrt{a} \\times \\sqrt{b}$.",
  method: [
    "Décomposer le nombre en un carré parfait et un entier.",
    "Séparer la racine en deux racines.",
    "Calculer la racine du carré parfait.",
  ],
  example: {
    statement: "Simplifier $\\sqrt{72}$.",
    steps: [
      "$72 = 36 \\times 2$ et 36 est un carré parfait.",
      "$\\sqrt{72} = \\sqrt{36} \\times \\sqrt{2}$.",
      "$\\sqrt{72} = 6\\sqrt{2}$.",
    ],
  },
  pitfall: "$\\sqrt{a + b} \\neq \\sqrt{a} + \\sqrt{b}$ : la racine ne se distribue pas sur une somme.",
  ...given,
})
