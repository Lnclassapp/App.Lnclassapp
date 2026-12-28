import { db, sql } from "@lnclass/db"
import { SheetKind, type SheetKindName } from "@lnclass/domain/classroom/entities/sheet-kind"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import type { SqlBool } from "kysely"
import { AudienceFilter } from "#server/infrastructure/catalog/queries/audience-filter.ts"
import { type PrepareExercise, PrepareSheetsQuery } from "#server/infrastructure/catalog/queries/prepare-sheets-query.ts"
import { StudentAudienceQuery } from "#server/infrastructure/catalog/queries/student-audience-query.ts"

type SheetFields = {
  kind: SheetKindName
  domId: string
  assignedOn: CalendarDate
  dueOn: CalendarDate | null
  notion: string | null
  remember: string | null
  notions: string[]
  courses: string[]
  materials: string[]
  exercises: PrepareExercise[]
  handIns: ReadonlyMap<string, string>
  number: number
  position: number
  total: number
}

/**
 * Un envoi. kind : interros (1 ou 2 exercices) ou devoirs (3 ou plus) ; domId : le repère de la feuille ; notion, remember : la notion
 * commune à tous les exercices et son « À retenir » ; notions : leurs noms sans doublon (la leçon pour un exercice sans notion) ;
 * dueOn : l'échéance la plus proche ; handIns : exercice => assignation à rendre (identifiants publics) ; number : son rang parmi les
 * feuilles de même kind (la plus récente est la n°1) ; position, total : son rang parmi tous les envois.
 */
export class AssignedSheet {
  readonly kind: SheetKindName
  readonly domId: string
  readonly assignedOn: CalendarDate
  readonly dueOn: CalendarDate | null
  readonly notion: string | null
  readonly remember: string | null
  readonly notions: string[]
  readonly courses: string[]
  readonly materials: string[]
  readonly exercises: PrepareExercise[]
  readonly handIns: ReadonlyMap<string, string>
  readonly number: number
  readonly position: number
  readonly total: number

  constructor(fields: SheetFields) {
    this.kind = fields.kind
    this.domId = fields.domId
    this.assignedOn = fields.assignedOn
    this.dueOn = fields.dueOn
    this.notion = fields.notion
    this.remember = fields.remember
    this.notions = fields.notions
    this.courses = fields.courses
    this.materials = fields.materials
    this.exercises = fields.exercises
    this.handIns = fields.handIns
    this.number = fields.number
    this.position = fields.position
    this.total = fields.total
  }

  /** L'exercice à continuer après `after` : le suivant sans copie rendue, sinon le premier. Avant le rendu, `copy` est null. */
  nextOpen({ after }: { after: string }): PrepareExercise | null {
    const rank = this.exercises.findIndex(({ publicId }) => publicId === after)
    const isOpen = ({ copy }: PrepareExercise): boolean => copy === null
    const next = rank === -1 ? undefined : this.exercises.slice(rank + 1).find(isOpen)
    return next ?? this.exercises.find(isOpen) ?? null
  }
}

type Row = Awaited<ReturnType<typeof assignedRows>>[number]

/** Les devoirs reçus de « Ma classe » : une feuille par envoi, la plus récente d'abord ; avant le rendu, ni copie ni correction (ADR-0121 §4). */
export class StudentAssignedSheetsQuery {
  static readonly DEVOIRS_FROM = SheetKind.DEVOIRS_FROM

  /** Vide sans classe principale active. Jamais le devoir d'une autre classe : la classe vient de l'appartenance de l'élève. */
  async call({ actor }: { actor: Actor | null }): Promise<AssignedSheet[]> {
    if (!actor?.isStudent) return []
    const membership = await db()
      .selectFrom("classroom_students")
      .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
      .where("classroom_students.student_id", "=", actor.userId)
      .where("classroom_students.primary", "=", true)
      .where("classroom_students.left_at", "is", null)
      .where("classrooms.status", "=", "active")
      .select("classroom_students.classroom_id as classroomId")
      .executeTakeFirst()
    if (!membership) return []
    const rows = await assignedRows(membership.classroomId, actor.userId)
    if (rows.length === 0) return []
    return sheets(rows, await exercisesOf(rows, actor), await handedIn(rows, actor.userId))
  }

  /** Le devoir reçu de cette ancre, parmi ceux de l'élève connecté seulement. */
  async sheet({ actor, domId }: { actor: Actor | null; domId: string }): Promise<AssignedSheet | null> {
    return (await this.call({ actor })).find((sheet) => sheet.domId === domId) ?? null
  }
}

/** UDR-0013 : rien d'un autre niveau que celui de l'élève ; ADR-0028 : un exercice publié, de sa notion et de son cours publiés. */
async function assignedRows(classroomId: number, studentId: number) {
  const audience = await new StudentAudienceQuery().call({ studentId })
  return db()
    .selectFrom("classroom_assignments")
    .innerJoin("exercises", "exercises.id", "classroom_assignments.assignable_id")
    .innerJoin("courses", "courses.id", "exercises.course_id")
    .innerJoin("materials", "materials.id", "courses.material_id")
    .leftJoin("essentials", "essentials.id", "exercises.essential_id")
    .where("classroom_assignments.classroom_id", "=", classroomId)
    .where("classroom_assignments.status", "=", "active")
    .where("classroom_assignments.assignable_type", "=", "Exercise")
    .where("exercises.status", "=", "published")
    .where("exercises.archived_at", "is", null)
    .where("courses.status", "=", "published")
    .where(sql<SqlBool>`(essentials.id IS NULL OR essentials.status = 'published')`)
    .where(AudienceFilter.courses(audience))
    .orderBy("classroom_assignments.id")
    .select([
      "classroom_assignments.id",
      "classroom_assignments.public_id as publicId",
      "classroom_assignments.batch_public_id as batch",
      "classroom_assignments.assigned_at as assignedAt",
      "classroom_assignments.due_on as dueOn",
      "exercises.public_id as exercisePublicId",
      "courses.slug as courseSlug",
      "courses.name as courseName",
      "materials.name as materialName",
      "essentials.id as essentialId",
      "essentials.name as essentialName",
      sql<string | null>`essentials.sheet->>'remember'`.as("remember"),
    ])
    .execute()
}

/** Une lecture par leçon de l'envoi, qui ne construit que les exercices assignés ; un exercice absent de sa feuille est écarté. */
async function exercisesOf(rows: Row[], actor: Actor): Promise<Map<string, PrepareExercise>> {
  const found = new Map<string, PrepareExercise>()
  for (const [courseSlug, courseRows] of Map.groupBy(rows, (row) => row.courseSlug)) {
    const only = courseRows.map((row) => row.exercisePublicId)
    const prepare = await new PrepareSheetsQuery().call({ courseSlug, actor, only })
    for (const publicId of only) {
      const exercise = prepare.exercise(publicId)
      if (exercise) found.set(publicId, exercise)
    }
  }
  return found
}

/** Les assignations dont l'élève a rendu la copie : une copie terminée rattachée (jamais une copie d'entraînement). */
async function handedIn(rows: Row[], studentId: number): Promise<Set<number | null>> {
  const ids = rows.map(({ id }) => id)
  const copies = await db()
    .selectFrom("exercise_sessions")
    .where("student_id", "=", studentId)
    .where("status", "=", "completed")
    .where("classroom_assignment_id", "in", ids)
    .select("classroom_assignment_id")
    .distinct()
    .execute()
  return new Set(copies.map((copy) => copy.classroom_assignment_id))
}

type Line = Row & { exercise: PrepareExercise }

function sheets(rows: Row[], exercises: Map<string, PrepareExercise>, returned: Set<number | null>): AssignedSheet[] {
  const visible = rows.flatMap((row): Line[] => {
    const exercise = exercises.get(row.exercisePublicId)
    return exercise ? [{ ...row, exercise }] : []
  })
  const batches = [...Map.groupBy(visible, (row) => row.batch ?? row.publicId)].map(([key, batch]) => ({
    key,
    batch,
    assignedAt: Math.max(...batch.map((row) => row.assignedAt.getTime())),
    id: Math.max(...batch.map((row) => row.id)),
  }))
  batches.sort((a, b) => b.assignedAt - a.assignedAt || b.id - a.id)
  const ranks = { interros: 0, devoirs: 0 }
  return batches.map(({ key, batch }, index) => {
    const kind = SheetKind.for(batch.length)
    ranks[kind] += 1
    return new AssignedSheet({
      ...content(batch, returned),
      kind,
      domId: `devoir-${key.toLowerCase()}`,
      number: ranks[kind],
      position: index + 1,
      total: batches.length,
    })
  })
}

function content(batch: Line[], returned: Set<number | null>): Omit<SheetFields, "kind" | "domId" | "number" | "position" | "total"> {
  // Comme `essentials.one? && essentials.first` : une notion commune malgré un exercice de toute la leçon, s'il ne vient pas en premier.
  const essentials = new Set(batch.flatMap((row) => row.essentialId ?? []))
  const [first] = batch
  const common = essentials.size === 1 && first?.essentialId != null ? first : null
  const remember = common?.remember ?? null
  const dueDates = batch.flatMap((row) => row.dueOn ?? []).sort()
  return {
    assignedOn: toCalendarDate(new Date(Math.min(...batch.map((row) => row.assignedAt.getTime())))),
    dueOn: dueDates[0] ?? null,
    notion: common?.essentialName ?? null,
    remember: isBlank(remember) ? null : remember,
    notions: unique(batch.map((row) => row.essentialName ?? row.courseName)),
    courses: unique(batch.map((row) => row.courseName)),
    materials: unique(batch.map((row) => row.materialName)),
    exercises: batch.map((row, index) => {
      const exercise = { ...row.exercise, number: index + 1, due: false }
      return returned.has(row.id) ? exercise : unanswered(exercise)
    }),
    handIns: new Map(batch.map((row) => [row.exercisePublicId, row.publicId])),
  }
}

const unique = (names: string[]): string[] => [...new Set(names)]

/** CA-16 : avant de rendre, ni note, ni correction, ni réponse d'une copie d'entraînement antérieure. */
const unanswered = (exercise: PrepareExercise): PrepareExercise => ({
  ...exercise,
  copy: null,
  questions: exercise.questions.map((question) => ({
    ...question,
    response: null,
    verdict: null,
    choices: question.choices?.map((choice) => ({ ...choice, picked: false })) ?? null,
  })),
})
