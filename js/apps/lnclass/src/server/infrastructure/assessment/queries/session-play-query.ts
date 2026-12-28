import { db, sql } from "@lnclass/db"
import { AnswerShuffle } from "@lnclass/domain/assessment/entities/answer-shuffle"
import { Question } from "@lnclass/domain/assessment/entities/question"
import { Figure } from "@lnclass/domain/catalog/entities/figure"

/** blank : la case d'une proposition d'une liste à plusieurs cases (0 sinon). Jamais de verdict : rien ne dit si elle est juste. */
export type SessionPlayAnswer = { id: number | null; content: string; index: number; blank: number }
export type SessionPlayItem = { index: number; content: string | null }
export type SessionPlayPair = { left: string; right: string | null }
/** Assez pour <img> : adresse, texte de remplacement, dimensions contre le saut de mise en page (UDR-0129 §3.4). */
export type SessionPlayImage = { publicId: string; alt: string | null; width: number; height: number }

type SessionPlayQuestionInput = Pick<SessionPlayQuestion, "id" | "number" | "content" | "questionType" | "answers"> &
  Partial<Pick<SessionPlayQuestion, "items" | "prompts" | "image" | "points" | "unit" | "starter" | "blanks" | "hasHint" | "hint">>

/**
 * number : rang de la question dans l'exercice ; image : son image au-dessus de l'énoncé, ou null (ADR-0105). Par type (ADR-0091 §4.4) :
 * - answers : les propositions mélangées d'une question à cocher, avec leur id ; vide pour tout autre type ;
 * - items : les étapes (ordering) ou la colonne de droite (matching), mélangées, sans id : seul leur indice d'affichage ;
 * - prompts : la colonne de gauche d'un matching, dans l'ordre des positions, sans id.
 * points, unit et starter se montrent avant la réponse ; jamais le corrigé ni la grille (ADR-0115). blanks : le nombre de cases (1 à 6).
 * hasHint : la question a un indice ; son texte (hint) n'est là qu'après l'ouverture.
 */
export class SessionPlayQuestion {
  readonly id: number
  readonly number: number
  readonly content: string
  readonly questionType: string
  readonly answers: SessionPlayAnswer[]
  readonly items: SessionPlayItem[]
  readonly prompts: string[]
  readonly image: SessionPlayImage | null
  readonly points: number
  readonly unit: string | null
  readonly starter: string | null
  readonly blanks: number
  readonly hasHint: boolean
  readonly hint: string | null

  constructor(input: SessionPlayQuestionInput) {
    this.id = input.id
    this.number = input.number
    this.content = input.content
    this.questionType = input.questionType
    this.answers = input.answers
    this.items = input.items ?? []
    this.prompts = input.prompts ?? []
    this.image = input.image ?? null
    this.points = input.points ?? 1
    this.unit = input.unit ?? null
    this.starter = input.starter ?? null
    this.blanks = input.blanks ?? 1
    this.hasHint = input.hasHint ?? false
    this.hint = input.hint ?? null
  }

  /** Plusieurs cases : la phrase porte un champ par `___`. */
  get isMultiBlank(): boolean {
    return this.blanks > 1
  }
  get kindName() {
    return Question.kindNameFor(this.questionType)
  }
  get expectedCount(): number {
    const expected = new Map(Object.entries(Question.EXPECTED)).get(this.questionType)
    if (expected === undefined) throw new Error(`${this.questionType} ne se coche pas`)
    return expected
  }
  get isMultiple(): boolean {
    return this.expectedCount > 1
  }
  /** Compte dans « n/T répondues » : une question corrigée par la machine (ni rédigée ni cahier). */
  get isCounted(): boolean {
    return Question.kindFor(this.questionType)?.AUTO_GRADED ?? false
  }
}

/**
 * correct : verdict de la tentative ; selectedAnswers : les seules propositions que l'élève a cochées (choix), ou ses étapes dans son
 * ordre (ordering) ; responseText : son texte (trous, nombre) ; pairs : ses paires (matching).
 */
export type SessionPlayFeedback = {
  questionId: number
  number: number
  content: string
  explanation: string | null
  correct: boolean
  questionType: string
  kindName: ReturnType<typeof Question.kindNameFor>
  selectedAnswers: SessionPlayAnswer[]
  responseText: string | null
  pairs: SessionPlayPair[]
}

/** resumeNumber : rang de la question où l'élève reprendra (UDR-0087 §3.3). */
export type SessionPlayRow = {
  sessionPublicId: string
  studentId: number
  status: string
  isCompleted: boolean
  exercisePublicId: string
  exerciseTitle: string
  answeredCount: number
  resumeNumber: number
  questionCount: number
  progressPercent: number
  nextQuestion: SessionPlayQuestion | null
  lastFeedback: SessionPlayFeedback | null
}

/**
 * La copie rendue à l'élève (UDR-0138 §3.2) : sujet et toutes les questions, mélange de la session. statementBlocks : le sujet en blocs
 * (ADR-0115), null sans blocs ; figure : la figure citée, null sinon ; hintedQuestionIds : les questions dont l'élève a ouvert l'indice.
 * Une feuille hors ligne (OfflinePackQuery) n'a pas de session : sessionPublicId, studentId et status y sont null.
 */
export type SessionPlayCopy = {
  sessionPublicId: string | null
  studentId: number | null
  status: string | null
  isCompleted: boolean
  isStarted: boolean
  exercisePublicId: string
  exerciseTitle: string
  statement: string | null
  questionCount: number
  questions: SessionPlayQuestion[]
  statementBlocks: unknown
  figure: Figure | null
  hintedQuestionIds: number[]
}

type AnswerRow = { id: number; content: string; matchContent: string | null; blank: number }
type Sheet = Partial<Pick<SessionPlayQuestion, "answers" | "items" | "prompts">>
type QuestionRow = { id: number; content: string; explanation: string | null; questionType: string }
type AttemptRow = { questionId: number; correct: boolean; selectedIds: number[]; responseText: string | null }

export class SessionPlayQuery {
  /** La figure de la leçon citée par figure_key, ou null : sans clé, clé introuvable ou entrée mal formée, jamais d'exception. */
  static figureFor(figures: unknown, key: string | null): Figure | null {
    if (key === null || key.trim() === "" || !Array.isArray(figures)) return null

    const raw: unknown = figures.find((figure: unknown) => isRecord(figure) && figure.key === key)
    return isRecord(raw) ? Figure.fromRaw(raw) : null
  }

  /** feedbackQuestionId : question qui vient d'être soumise ; son verdict n'est lu que si elle est tentée. */
  async call(input: { publicId: string; feedbackQuestionId?: number | null }): Promise<SessionPlayRow | null> {
    const session = await db()
      .selectFrom("exercise_sessions")
      .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
      .where("exercise_sessions.public_id", "=", input.publicId)
      .select([
        "exercise_sessions.id",
        "exercise_sessions.public_id",
        "exercise_sessions.student_id",
        "exercise_sessions.status",
        "exercise_sessions.answered_count",
        "exercise_sessions.question_count",
        "exercise_sessions.progress_percent",
        "exercises.id as exercise_id",
        "exercises.public_id as exercise_public_id",
        "exercises.title",
      ])
      .executeTakeFirst()
    if (!session) return null

    const questions = await db()
      .selectFrom("questions")
      .where("exercise_id", "=", session.exercise_id)
      .orderBy("position")
      .orderBy("id")
      .select(["id", "content", "explanation", "question_type as questionType"])
      .execute()
    const rows = await db()
      .selectFrom("question_attempts")
      .where("exercise_session_id", "=", session.id)
      .select(["question_id as questionId", "correct", "selected_answer_ids as selectedIds", "response_text as responseText"])
      .execute()
    const attempts = new Map(rows.map((attempt) => [attempt.questionId, attempt]))
    return {
      sessionPublicId: session.public_id,
      studentId: session.student_id,
      status: session.status,
      isCompleted: session.status === "completed",
      exercisePublicId: session.exercise_public_id,
      exerciseTitle: session.title,
      answeredCount: session.answered_count,
      resumeNumber: session.answered_count + 1,
      questionCount: session.question_count,
      progressPercent: session.progress_percent,
      nextQuestion: await nextQuestion(session.id, questions, attempts),
      lastFeedback: await feedback(session.id, questions, attempts, input.feedbackQuestionId ?? null),
    }
  }

  /**
   * Toute la copie : une requête pour les questions, une pour leurs propositions, une pour leurs images.
   * Les identifiants ne servent qu'au mélange, ici, côté serveur (ADR-0091 §4.4).
   */
  async copy({ publicId }: { publicId: string }): Promise<SessionPlayCopy | null> {
    const session = await db()
      .selectFrom("exercise_sessions")
      .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .where("exercise_sessions.public_id", "=", publicId)
      .select([
        "exercise_sessions.id",
        "exercise_sessions.public_id",
        "exercise_sessions.student_id",
        "exercise_sessions.status",
        "exercise_sessions.question_count",
        "exercises.id as exercise_id",
        "exercises.public_id as exercise_public_id",
        "exercises.title",
        "exercises.statement",
        "exercises.statement_blocks",
        "courses.figures",
        "exercises.figure_key",
        "exercise_sessions.hinted_question_ids",
      ])
      .executeTakeFirst()
    if (!session) return null

    const questions = await db()
      .selectFrom("questions")
      .where("exercise_id", "=", session.exercise_id)
      .orderBy("position")
      .orderBy("id")
      .select(["id", "content", "question_type as questionType", "points", "unit", "starter"])
      .select(sql<boolean>`hint IS NOT NULL`.as("hasHint"))
      .execute()
    const hints = await openedHints(session.hinted_question_ids)
    const ids = questions.map((question) => question.id)
    const answers = await answersOf(ids)
    const images = await imagesOf(ids)
    return {
      sessionPublicId: session.public_id,
      studentId: session.student_id,
      status: session.status,
      isCompleted: session.status === "completed",
      isStarted: session.status === "started",
      exercisePublicId: session.exercise_public_id,
      exerciseTitle: session.title,
      statement: session.statement,
      questionCount: session.question_count,
      questions: questions.map((question, index) => {
        const rows = answers.get(question.id) ?? []
        return new SessionPlayQuestion({
          answers: [],
          ...question,
          number: index + 1,
          image: images.get(question.id) ?? null,
          blanks: Math.max(0, ...rows.map((row) => row.blank)) + 1,
          hint: hints.get(question.id) ?? null,
          ...sheet(session.id, question.id, question.questionType, rows),
        })
      }),
      statementBlocks: session.statement_blocks,
      figure: SessionPlayQuery.figureFor(session.figures, session.figure_key),
      hintedQuestionIds: session.hinted_question_ids,
    }
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)

/** Le texte d'un indice n'entre dans la copie que pour les questions dont l'ouverture est enregistrée. */
async function openedHints(questionIds: number[]): Promise<Map<number, string | null>> {
  if (questionIds.length === 0) return new Map()
  const rows = await db().selectFrom("questions").where("id", "in", questionIds).select(["id", "hint"]).execute()
  return new Map(rows.map((row) => [row.id, row.hint]))
}

async function answersOf(questionIds: number[]): Promise<Map<number, AnswerRow[]>> {
  if (questionIds.length === 0) return new Map()
  const rows = await db()
    .selectFrom("answers")
    .where("question_id", "in", questionIds)
    .orderBy("question_id")
    .orderBy("position")
    .orderBy("id")
    .select(["question_id as questionId", "id", "content", "match_content as matchContent", "blank"])
    .execute()
  return Map.groupBy(rows, (row) => row.questionId)
}

/** { question_id => image } ; une requête pour toutes les questions. */
export async function imagesOf(questionIds: number[]): Promise<Map<number, SessionPlayImage>> {
  if (questionIds.length === 0) return new Map()
  const rows = await db()
    .selectFrom("question_images")
    .where("question_id", "in", questionIds)
    .select(["question_id as questionId", "public_id as publicId", "alt", "width", "height"])
    .$narrowType<{ questionId: number }>()
    .execute()
  return new Map(rows.map(({ questionId, ...image }) => [questionId, image]))
}

/** Par type : propositions mélangées d'un choix (avec leur id), étapes ou colonne de droite mélangées sans id, colonne de gauche. */
function sheet(sessionId: number, questionId: number, questionType: string, rows: AnswerRow[]): Sheet {
  switch (Question.kindNameFor(questionType)) {
    case "choice":
    case "select":
      return {
        answers: shuffledRows(sessionId, questionId, rows).map(({ id, content, blank }, index) => ({ id, content, index, blank })),
      }
    case "ordering":
      return { items: items(sessionId, questionId, rows, (row) => row.content) }
    case "matching":
      return { prompts: rows.map((row) => row.content), items: items(sessionId, questionId, rows, (row) => row.matchContent) }
    default:
      return {}
  }
}

/** Première question, par position, sans tentative dans cette session. */
async function nextQuestion(
  sessionId: number,
  questions: QuestionRow[],
  attempts: Map<number, AttemptRow>,
): Promise<SessionPlayQuestion | null> {
  const index = questions.findIndex((question) => !attempts.has(question.id))
  const question = questions[index]
  if (!question) return null

  const { id, content, questionType } = question
  const image = (await imagesOf([id])).get(id) ?? null
  return new SessionPlayQuestion({
    id,
    number: index + 1,
    content,
    questionType,
    answers: [],
    image,
    ...(await displayed(sessionId, id, questionType)),
  })
}

/**
 * Ce que la page montre avant la réponse, par type ; les identifiants ne servent qu'au mélange, ici, côté serveur. Comme en Rails, une
 * liste de choix (« select ») n'y a pas ses propositions : seule la copie entière les montre.
 */
async function displayed(sessionId: number, questionId: number, questionType: string): Promise<Sheet> {
  const kind = Question.kindNameFor(questionType)
  if (kind !== "choice" && kind !== "ordering" && kind !== "matching") return {}

  const shown = sheet(sessionId, questionId, questionType, (await answersOf([questionId])).get(questionId) ?? [])
  return shown.answers ? { answers: shown.answers.map((answer) => ({ ...answer, blank: 0 })) } : shown
}

/** Mélangées, mais dans le même ordre à chaque affichage de la même session (AS-09). avoid : la solution, jamais montrée telle quelle. */
function shuffledRows<R extends { id: number }>(sessionId: number, questionId: number, rows: R[], avoid: number[] | null = null): R[] {
  const ids = rows.map((row) => row.id)
  const byId = new Map(rows.map((row) => [row.id, row]))
  return AnswerShuffle.for({ sessionId, questionId, ids, avoid }).flatMap((id) => byId.get(id) ?? [])
}

/** rows, dans l'ordre des positions : c'est la solution que le mélange évite (ADR-0091 §4.4). */
export function items<R extends { id: number }>(
  sessionId: number,
  questionId: number,
  rows: R[],
  textOf: (row: R) => string | null,
): SessionPlayItem[] {
  const solution = rows.map((row) => row.id)
  return shuffledRows(sessionId, questionId, rows, solution).map((row, index) => ({ index, content: textOf(row) }))
}

async function feedback(
  sessionId: number,
  questions: QuestionRow[],
  attempts: Map<number, AttemptRow>,
  questionId: number | null,
): Promise<SessionPlayFeedback | null> {
  const index = questions.findIndex((question) => question.id === questionId)
  const question = questions[index]
  const attempt = question && attempts.get(question.id)
  if (!attempt) return null

  const { id, content, explanation, questionType } = question
  return {
    questionId: id,
    number: index + 1,
    content,
    explanation,
    correct: attempt.correct,
    questionType,
    kindName: Question.kindNameFor(questionType),
    responseText: attempt.responseText,
    ...(await choices(sessionId, id, questionType, attempt.selectedIds)),
  }
}

/**
 * Filtrées par la base pour un choix : une proposition juste que l'élève n'a pas cochée n'est jamais lue (UDR-0022).
 * Pour l'ordre et relier, les éléments sont lus, mais seule la réponse de l'élève est rendue (ADR-0091 §4.4).
 */
async function choices(
  sessionId: number,
  questionId: number,
  questionType: string,
  ids: number[],
): Promise<Pick<SessionPlayFeedback, "selectedAnswers" | "pairs">> {
  const answers = db().selectFrom("answers").where("question_id", "=", questionId)
  switch (Question.kindNameFor(questionType)) {
    case "choice": {
      const order = shuffledRows(sessionId, questionId, await answers.select("id").execute()).map((row) => row.id)
      const selected =
        ids.length === 0 ? [] : await answers.where("id", "in", ids).orderBy("position").orderBy("id").select(["id", "content"]).execute()
      return { selectedAnswers: selected.map(({ id, content }) => ({ id, content, index: order.indexOf(id), blank: 0 })), pairs: [] }
    }
    case "ordering": {
      const rows = ids.length === 0 ? [] : await answers.where("id", "in", ids).select(["id", "content"]).execute()
      const contents = new Map(rows.map((row) => [row.id, row.content]))
      return { selectedAnswers: ids.map((id, index) => ({ id: null, content: contents.get(id) ?? "", index, blank: 0 })), pairs: [] }
    }
    case "matching":
      return { selectedAnswers: [], pairs: studentPairs((await answersOf([questionId])).get(questionId) ?? [], ids) }
    default:
      return { selectedAnswers: [], pairs: [] }
  }
}

/** Les paires de l'élève : chaque élément de gauche, dans l'ordre des positions, avec le côté droit qu'il a choisi. */
export function studentPairs(rows: { id: number; content: string; matchContent: string | null }[], ids: number[]): SessionPlayPair[] {
  const rights = new Map(rows.map((row) => [row.id, row.matchContent]))
  return rows.map((row, index) => ({ left: row.content, right: rights.get(ids[index] ?? 0) ?? null }))
}
