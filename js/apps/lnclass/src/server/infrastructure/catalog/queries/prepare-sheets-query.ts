import { db, sql } from "@lnclass/db"
import { Question } from "@lnclass/domain/assessment/entities/question"
import type { Figure } from "@lnclass/domain/catalog/entities/figure"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { SqlBool } from "kysely"
import {
  imagesOf,
  items,
  type SessionPlayAnswer,
  type SessionPlayImage,
  type SessionPlayItem,
  SessionPlayQuery,
  SessionPlayQuestion,
} from "../../assessment/queries/session-play-query.ts"
import { PendingAssignmentRepository } from "../../assessment/repositories/pending-assignment-repository.ts"
import { CatalogAssignmentTargetsQuery, stateKey, Target, type Targets } from "../../classroom/queries/catalog-assignment-targets-query.ts"

export type PrepareSheetKind = "notion" | "lesson_wide" | "subject"
export type PrepareQuestionKind = "mcq" | "true_false" | "fill_in" | "calculation" | "other"
export type PrepareVerdict = "correct" | "wrong" | "empty"
export type PrepareBare = { essentialSlug: string; title: string }
/** passed : toutes les questions justes ; la note de la copie est celle de sa page de résultat (sur 20). */
export type PrepareCopy = { sessionPublicId: string; passed: boolean }
/** index : le rang dans l'ordre de la feuille (celui qu'elle poste) ; picked : coché par l'élève dans sa copie corrigée. */
export type PrepareChoice = { index: number; letter: string; content: string; picked: boolean }
/**
 * play : pour « other », la question de la session de lecture. multiple : un QCM à 2 ou 3 réponses justes (expected : le nombre à cocher,
 * 1 sinon). La correction (response, verdict) n'est lue que pour un exercice corrigé : null avant. hint : l'indice de la question, null
 * s'il est vide ; points : 1 par défaut, additionnés par la vue de l'épreuve.
 */
export type PrepareQuestion = {
  id: number
  number: number
  kind: PrepareQuestionKind
  content: string
  unit: string | null
  multiple: boolean
  expected: number
  choices: PrepareChoice[] | null
  play: SessionPlayQuestion | null
  image: SessionPlayImage | null
  response: string | null
  verdict: PrepareVerdict | null
  hint: string | null
  points: number
}
/**
 * copy : la dernière copie terminée de l'élève, null sans copie ou hors élève ; due : un élève doit encore rendre cet exercice à son
 * enseignant (CA-17) ; status : le statut éditorial, que seule l'équipe lit sur la feuille.
 */
export type PrepareExercise = {
  publicId: string
  number: number
  title: string
  statement: string | null
  statementBlocks: unknown
  figure: Figure | null
  hint: string | null
  questions: PrepareQuestion[]
  copy: PrepareCopy | null
  due: boolean
  status: string
}

type SheetFields = {
  kind: PrepareSheetKind
  domId: string
  title: string | null
  note: string | null
  number: number
  total: number
  exercises: PrepareExercise[]
}

/** domId : l'ancre (« notion-<slug> », « toute-la-lecon », « sujet-<n> ») ; note : « À retenir » (notion) ou « Notions mobilisées »
 * (sujet), null si vide ; number / total : « Notion n / N », « Sujet n / N ». */
export class PrepareSheet {
  readonly kind: PrepareSheetKind
  readonly domId: string
  readonly title: string | null
  readonly note: string | null
  readonly number: number
  readonly total: number
  readonly exercises: PrepareExercise[]

  constructor({ kind, domId, title, note, number, total, exercises }: SheetFields) {
    this.kind = kind
    this.domId = domId
    this.title = title
    this.note = note
    this.number = number
    this.total = total
    this.exercises = exercises
  }

  /** Le compte de « x / n exercices réussis ». */
  get passed(): number {
    return this.exercises.filter(({ copy }) => copy?.passed).length
  }

  get progressId(): string {
    return `sheet-progress-${this.domId}`
  }

  /** L'exercice à continuer après `after` : le suivant sans copie, sinon le premier sans copie. « Fait » = copie terminée, réussie ou non. */
  nextOpen({ after }: { after: string }): PrepareExercise | null {
    const rank = this.exercises.findIndex(({ publicId }) => publicId === after)
    const isOpen = ({ copy }: PrepareExercise): boolean => copy === null
    const next = rank === -1 ? undefined : this.exercises.slice(rank + 1).find(isOpen)
    return next ?? this.exercises.find(isOpen) ?? null
  }
}

type PrepareFields = {
  interros: PrepareSheet[]
  devoirs: PrepareSheet[]
  targets: Targets | null
  bare: PrepareBare[]
  courseName: string | null
  materialName: string | null
  levelName: string | null
}

/** interros, devoirs : dans l'ordre de la page ; targets : null hors enseignant (ou équipe sans classe) ; bare : les notions lisibles par
 * ce rôle qui n'ont aucun exercice visible (leur ancre reste la cible des liens) ; les trois noms : le cartouche de chaque feuille. */
export class Prepare {
  readonly interros: PrepareSheet[]
  readonly devoirs: PrepareSheet[]
  readonly targets: Targets | null
  readonly bare: PrepareBare[]
  readonly courseName: string | null
  readonly materialName: string | null
  readonly levelName: string | null

  constructor({ interros, devoirs, targets, bare, courseName, materialName, levelName }: PrepareFields) {
    this.interros = interros
    this.devoirs = devoirs
    this.targets = targets
    this.bare = bare
    this.courseName = courseName
    this.materialName = materialName
    this.levelName = levelName
  }

  get sheets(): PrepareSheet[] {
    return [...this.interros, ...this.devoirs]
  }

  exercise(publicId: string): PrepareExercise | null {
    return this.sheets.flatMap(({ exercises }) => exercises).find((exercise) => exercise.publicId === publicId) ?? null
  }

  sheetOf(publicId: string): PrepareSheet | null {
    return this.sheets.find(({ exercises }) => exercises.some((exercise) => exercise.publicId === publicId)) ?? null
  }

  /** null si l'ancre n'existe pas ou plus. */
  sheet(domId: string): PrepareSheet | null {
    return this.sheets.find((sheet) => sheet.domId === domId) ?? null
  }
}

// Le mélange des étapes (ordre, relier) n'a pas de session avant la vérification : la feuille les montre dans celui de cette graine.
const SHEET_SEED = 0
const KIND_OF = new Map<string, PrepareQuestionKind>([
  ["true_false", "true_false"],
  ["single_choice", "mcq"],
  ["multiple_correct_2", "mcq"],
  ["multiple_correct_3", "mcq"],
  ["fill_blank", "fill_in"],
  ["numeric", "calculation"],
])
const EMPTY = new Prepare({ interros: [], devoirs: [], targets: null, bare: [], courseName: null, materialName: null, levelName: null })

/** Le `presence` de Rails : un texte vide ou blanc devient null. */
const presence = (text: string | null): string | null => (text === null || /^\p{White_Space}*$/u.test(text) ? null : text)

type ExerciseRow = Awaited<ReturnType<typeof exerciseRows>>[number]
type Built = Map<number, PrepareExercise>
type AnswerRow = { id: number; content: string; match_content: string | null }
type QuestionRow = {
  id: number
  question_type: string
  content: string
  unit: string | null
  starter: string | null
  hint: string | null
  points: number
  answers: AnswerRow[]
  image: SessionPlayImage | null
}
type Attempt = { correct: boolean; selected_answer_ids: number[]; response_text: string | null; unanswered: boolean }
type Corrected = { copy: PrepareCopy; taken: Map<number, Attempt> }

/** Les feuilles « Prépare interros » (une par notion, puis « Toute la leçon ») et « Prépare devoirs » (une par sujet) de la leçon. */
export class PrepareSheetsQuery {
  static readonly SHEET_SEED = SHEET_SEED
  static readonly EMPTY = EMPTY

  /**
   * Un cours inconnu rend des listes vides ; la lecture d'un brouillon est l'affaire de ReadPublishedPolicy, en amont. only : les seuls
   * exercices à construire (questions, copies, devoirs dus) ; leur numéro reste leur rang dans la feuille entière. null : tous.
   */
  async call(input: {
    courseSlug: string
    actor: Actor | null
    classroomPublicId?: string | null
    only?: readonly string[] | null
  }): Promise<Prepare> {
    const { courseSlug, actor } = input
    const only = input.only ?? null
    const course = await db()
      .selectFrom("courses")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .innerJoin("levels", "levels.id", "courses.level_id")
      .where("courses.slug", "=", courseSlug)
      .select(["courses.id", "courses.name", "courses.figures", "materials.name as materialName", "levels.name as levelName"])
      .executeTakeFirst()
    if (!course) return EMPTY

    const team = actor?.isTeam ?? false
    const rows = await exerciseRows(course.id, team)
    const built = await this.buildExercises(only ? rows.filter((row) => only.includes(row.public_id)) : rows, course.figures, actor)
    return new Prepare({
      interros: await this.interros(course.id, rows, built),
      devoirs: await this.devoirs(course.id, rows, built),
      targets: await this.targets(courseSlug, actor, rows, input.classroomPublicId ?? null),
      bare: await this.bare(course.id, rows, team),
      courseName: course.name,
      materialName: course.materialName,
      levelName: course.levelName,
    })
  }

  /** Les exercices construits, sans numéro : c'est le rang dans la feuille, posé quand la feuille est connue. */
  private async buildExercises(rows: ExerciseRow[], figures: unknown, actor: Actor | null): Promise<Built> {
    const ids = rows.map(({ id }) => id)
    const questions = await questionRows(ids)
    const copies = actor?.isStudent ? await completedCopies(ids, actor.userId) : new Map<number, Corrected>()
    const due = actor?.isStudent
      ? await new PendingAssignmentRepository().pendingExercisePublicIds({
          studentId: actor.userId,
          exercisePublicIds: rows.map((row) => row.public_id),
        })
      : new Set<string>()
    return new Map(
      rows.map((row) => {
        const corrected = copies.get(row.id) ?? null
        const list = questions.get(row.id) ?? []
        return [
          row.id,
          {
            publicId: row.public_id,
            number: 0,
            title: row.title,
            statement: row.statement,
            statementBlocks: row.statement_blocks,
            figure: SessionPlayQuery.figureFor(figures, row.figure_key),
            hint: presence(row.hint),
            questions: list.map((question, index) => buildQuestion(question, index + 1, corrected?.taken ?? null)),
            copy: corrected?.copy ?? null,
            due: due.has(row.public_id),
            status: row.status,
          },
        ]
      }),
    )
  }

  private async interros(courseId: number, rows: ExerciseRow[], built: Built): Promise<PrepareSheet[]> {
    const byEssential = Map.groupBy(rows, (row) => row.essential_id)
    const notions = await db()
      .selectFrom("essentials")
      .where("course_id", "=", courseId)
      .where(sql<SqlBool>`id = ANY(${presentIds(byEssential)})`)
      .orderBy("position")
      .orderBy("id")
      .select(["id", "slug", "name", sql<string | null>`essentials.sheet->>'remember'`.as("remember")])
      .execute()
    const wide = (byEssential.get(null) ?? []).filter((row) => row.subject_id === null)
    const total = notions.length + (wide.length === 0 ? 0 : 1)
    const sheets = notions.map(({ id, slug, name, remember }, index) =>
      buildSheet(
        { kind: "notion", domId: `notion-${slug}`, title: name, note: remember, number: index + 1, total },
        byEssential.get(id) ?? [],
        built,
      ),
    )
    if (wide.length === 0) return sheets
    const lesson = { kind: "lesson_wide", domId: "toute-la-lecon", title: null, note: null, number: total, total } as const
    return [...sheets, buildSheet(lesson, wide, built)]
  }

  /** Le sujet doit être de cette leçon : un exercice rattaché au sujet d'une autre leçon ne s'affiche jamais. */
  private async devoirs(courseId: number, rows: ExerciseRow[], built: Built): Promise<PrepareSheet[]> {
    const bySubject = Map.groupBy(rows, (row) => row.subject_id)
    const subjects = await db()
      .selectFrom("subjects")
      .where(sql<SqlBool>`id = ANY(${presentIds(bySubject)})`)
      .where("course_id", "=", courseId)
      .orderBy("position")
      .orderBy("id")
      .select(["id", "position", "title", "notions"])
      .execute()
    return subjects.map(({ id, position, title, notions }, index) =>
      buildSheet(
        { kind: "subject", domId: `sujet-${position}`, title, note: notions, number: index + 1, total: subjects.length },
        bySubject.get(id) ?? [],
        built,
      ),
    )
  }

  /** ADR-0028 : l'élève lit les notions publiées ; l'équipe, toutes. */
  private bare(courseId: number, rows: ExerciseRow[], team: boolean): Promise<PrepareBare[]> {
    let scope = db()
      .selectFrom("essentials")
      .where("course_id", "=", courseId)
      .where(sql<SqlBool>`id <> ALL(${presentIds(Map.groupBy(rows, (row) => row.essential_id))})`)
    if (!team) scope = scope.where("status", "=", "published")
    return scope.orderBy("position").orderBy("id").select(["slug as essentialSlug", "name as title"]).execute()
  }

  private async targets(
    courseSlug: string,
    actor: Actor | null,
    rows: ExerciseRow[],
    classroomPublicId: string | null,
  ): Promise<Targets | null> {
    const exercisePublicIds = rows.filter(({ status }) => status === "published").map((row) => row.public_id)
    if (actor?.isTeam && classroomPublicId !== null) return this.teamTargets(courseSlug, classroomPublicId, exercisePublicIds)
    if (!actor?.isTeacher) return null
    const { userId: teacherId, schoolId } = actor
    return new CatalogAssignmentTargetsQuery().call({ teacherId, schoolId, courseSlug, exercisePublicIds })
  }

  /**
   * L'équipe lue depuis une classe n'a que celle-ci pour cible (niveau et série du cours, classe active) ; elle n'a pas de jours de séance,
   * donc jamais la modale (ADR-0072 §4.3). Si la classe ne convient pas au cours : aucune cible, la vue dit « aucune classe ».
   */
  private async teamTargets(courseSlug: string, classroomPublicId: string, exercisePublicIds: string[]): Promise<Targets> {
    const course = await db()
      .selectFrom("courses")
      .innerJoin("levels", "levels.id", "courses.level_id")
      .leftJoin("series", "series.id", "courses.series_id")
      .where("courses.slug", "=", courseSlug)
      .select(["courses.level_id", "courses.series_id", "levels.name as levelName", "series.name as seriesName"])
      .executeTakeFirstOrThrow()
    let scope = db()
      .selectFrom("classrooms")
      .where("public_id", "=", classroomPublicId)
      .where("status", "=", "active")
      .where("level_id", "=", course.level_id)
    if (course.series_id !== null) scope = scope.where("series_id", "=", course.series_id)
    const classroom = await scope.select(["id", "public_id as publicId", "name"]).executeTakeFirst()
    const scopeLabel = [course.levelName, course.seriesName].filter((name) => name !== null).join(" ")
    if (!classroom) return { scopeLabel, classrooms: [], states: new Map() }

    const { id, publicId, name } = classroom
    const active = await db()
      .selectFrom("classroom_assignments")
      .innerJoin("exercises", "exercises.id", "classroom_assignments.assignable_id")
      .where("classroom_assignments.classroom_id", "=", id)
      .where("classroom_assignments.status", "=", "active")
      .where("classroom_assignments.assignable_type", "=", "Exercise")
      .where(sql<SqlBool>`exercises.public_id = ANY(${exercisePublicIds})`)
      .select([
        "exercises.public_id as exercise",
        "classroom_assignments.public_id as assignmentPublicId",
        "classroom_assignments.due_on as dueOn",
      ])
      .execute()
    const states = new Map(active.map(({ exercise, ...state }) => [stateKey(publicId, exercise), state]))
    return { scopeLabel, classrooms: [new Target({ publicId, name, needsSessionDays: false })], states }
  }
}

const presentIds = (groups: Map<number | null, unknown>): number[] => [...groups.keys()].filter((id) => id !== null)

/** CA-30 : un exercice archivé ne figure ici pour personne ; l'équipe garde les brouillons. ADR-0028 : l'élève lit un exercice publié dont
 * la notion est publiée (celui de toute la leçon ou d'un sujet n'en a pas). */
const exerciseRows = (courseId: number, team: boolean) => {
  const scope = db()
    .selectFrom("exercises")
    .leftJoin("essentials", "essentials.id", "exercises.essential_id")
    .where("exercises.course_id", "=", courseId)
    .where("exercises.archived_at", "is", null)
    .where("exercises.status", "<>", "archived")
    .orderBy("exercises.position")
    .orderBy("exercises.id")
    .select([
      "exercises.id",
      "exercises.public_id",
      "exercises.title",
      "exercises.status",
      "exercises.essential_id",
      "exercises.subject_id",
      "exercises.statement",
      "exercises.statement_blocks",
      "exercises.figure_key",
      "exercises.hint",
    ])
  if (team) return scope.execute()
  return scope
    .where("exercises.status", "=", "published")
    .where(sql<SqlBool>`(essentials.id IS NULL OR essentials.status = 'published')`)
    .execute()
}

const buildSheet = (fields: Omit<SheetFields, "exercises">, rows: ExerciseRow[], built: Built): PrepareSheet => {
  const exercises = rows.flatMap((row, index) => {
    const exercise = built.get(row.id)
    return exercise ? { ...exercise, number: index + 1 } : []
  })
  return new PrepareSheet({ ...fields, note: presence(fields.note), exercises })
}

/** Questions, propositions et images par exercice, en trois lectures pour toute la leçon (ni N+1, ni une par exercice). */
const questionRows = async (exerciseIds: number[]): Promise<Map<number, QuestionRow[]>> => {
  const rows = await db()
    .selectFrom("questions")
    .where(sql<SqlBool>`exercise_id = ANY(${exerciseIds})`)
    .orderBy("exercise_id")
    .orderBy("position")
    .orderBy("id")
    .select(["exercise_id", "id", "question_type", "content", "unit", "starter", "hint", "points"])
    .execute()
  const ids = rows.map(({ id }) => id)
  const answers = await db()
    .selectFrom("answers")
    .where(sql<SqlBool>`question_id = ANY(${ids})`)
    .orderBy("question_id")
    .orderBy("position")
    .orderBy("id")
    .select(["question_id", "id", "content", "match_content"])
    .execute()
  const imageOf = await imagesOf(ids)
  const answersOf = Map.groupBy(answers, (answer) => answer.question_id)
  return Map.groupBy(
    rows.map((row) => ({ ...row, answers: answersOf.get(row.id) ?? [], image: imageOf.get(row.id) ?? null })),
    (row) => row.exercise_id,
  )
}

/** La dernière copie terminée de l'élève par exercice, avec ses tentatives par question. */
const completedCopies = async (exerciseIds: number[], studentId: number): Promise<Map<number, Corrected>> => {
  const sessions = await db()
    .selectFrom("exercise_sessions")
    .distinctOn("exercise_id")
    .where("student_id", "=", studentId)
    .where(sql<SqlBool>`exercise_id = ANY(${exerciseIds})`)
    .where("status", "=", "completed")
    .orderBy("exercise_id")
    .orderBy("completed_at", "desc")
    .orderBy("id", "desc")
    .select(["exercise_id", "id", "public_id", "correct_count", "question_count"])
    .execute()
  const attempts = await db()
    .selectFrom("question_attempts")
    .where(sql<SqlBool>`exercise_session_id = ANY(${sessions.map(({ id }) => id)})`)
    .select(["exercise_session_id", "question_id", "correct", "selected_answer_ids", "response_text", "unanswered"])
    .execute()
  const bySession = Map.groupBy(attempts, (attempt) => attempt.exercise_session_id)
  return new Map(
    sessions.map((session) => [
      session.exercise_id,
      {
        copy: { sessionPublicId: session.public_id, passed: session.correct_count === session.question_count },
        taken: new Map((bySession.get(session.id) ?? []).map((attempt) => [attempt.question_id, attempt])),
      },
    ]),
  )
}

/** taken : les tentatives de la copie terminée, null si l'exercice n'est pas corrigé. */
const buildQuestion = (row: QuestionRow, number: number, taken: Map<number, Attempt> | null): PrepareQuestion => {
  const kind = KIND_OF.get(row.question_type) ?? "other"
  const attempt = taken?.get(row.id) ?? null
  const picked = attempt?.selected_answer_ids ?? []
  const text = attempt?.response_text ?? null
  const isEmpty = attempt?.unanswered || (picked.length === 0 && text === null)
  const verdict = isEmpty ? "empty" : attempt?.correct ? "correct" : "wrong"
  const expected = new Map<string, number>(Object.entries(Question.EXPECTED)).get(row.question_type) ?? 1
  return {
    id: row.id,
    number,
    kind,
    content: row.content,
    unit: presence(row.unit),
    image: row.image,
    multiple: expected > 1,
    expected,
    choices: kind === "mcq" || kind === "true_false" ? buildChoices(row.answers, picked) : null,
    play: kind === "other" ? buildPlay(row, number) : null,
    response: text,
    verdict: taken !== null && Question.kindFor(row.question_type)?.AUTO_GRADED ? verdict : null,
    hint: presence(row.hint),
    points: row.points,
  }
}

const buildChoices = (answers: AnswerRow[], picked: number[]): PrepareChoice[] =>
  answers.map(({ id, content }, index) => ({
    index,
    letter: String.fromCharCode(65 + index),
    content,
    picked: picked.includes(id),
  }))

/** La question de la session de lecture, pour le partiel de son type : propositions dans l'ordre des positions (select) ou dans le mélange
 * de la feuille (ordre, relier), sans jamais dire laquelle est juste. */
const buildPlay = (row: QuestionRow, number: number): SessionPlayQuestion => {
  const { id, content, question_type: questionType, image, unit, starter, answers } = row
  return new SessionPlayQuestion({ id, number, content, questionType, answers: [], image, unit, starter, ...playDetails(row, answers) })
}

type PlayDetails = { answers?: SessionPlayAnswer[]; items?: SessionPlayItem[]; prompts?: string[] }

const playDetails = (row: QuestionRow, answers: AnswerRow[]): PlayDetails => {
  switch (Question.kindNameFor(row.question_type)) {
    case "select":
      return { answers: answers.map(({ id, content }, index) => ({ id, content, index, blank: 0 })) }
    case "ordering":
      return { items: items(SHEET_SEED, row.id, answers, ({ content }) => content) }
    case "matching":
      return { prompts: answers.map(({ content }) => content), items: items(SHEET_SEED, row.id, answers, (answer) => answer.match_content) }
    default:
      return {}
  }
}
