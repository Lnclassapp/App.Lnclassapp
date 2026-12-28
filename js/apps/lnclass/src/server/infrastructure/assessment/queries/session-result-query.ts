import { db, sql } from "@lnclass/db"
import { Appreciation } from "@lnclass/domain/assessment/entities/appreciation"
import { Comprehension, type Trend } from "@lnclass/domain/assessment/entities/comprehension"
import { GapOutcome, type GapOutcomeKind } from "@lnclass/domain/assessment/entities/gap-outcome"
import { type BadgeLevel, Grading, type Mastery } from "@lnclass/domain/assessment/entities/grading"
import { Question } from "@lnclass/domain/assessment/entities/question"
import { Medals } from "./medals.ts"
import { OfflinePackMark } from "./offline-pack-mark.ts"
import { type SessionPlayPair, studentPairs } from "./session-play-query.ts"

/**
 * Les points du résultat (ADR-0115) : earned et graded, des seules questions corrigées automatiquement ; manual, des réponses rédigées
 * et du cahier, à comparer au corrigé ; weighted : au moins une question n'est pas à 1 point, ou a plusieurs cases.
 */
export type SessionResultPoints = { earned: number; graded: number; manual: number; weighted: boolean }

/**
 * trend : Comprehension.trendFor ; les trois notes sur 20, du premier, du meilleur et du dernier score (cette session).
 * firstMedal : la première médaille gagnée ; medalDebut : cette session donne la toute première.
 */
export type SessionResultProgress = {
  trend: Trend | null
  firstGrade: number
  bestGrade: number
  currentGrade: number
  firstMedal: BadgeLevel | null
  bestMedal: BadgeLevel | null
  currentMedal: BadgeLevel | null
  medalDebut: boolean
}

/** Sans reveal, correct vaut null : la colonne n'est pas lue, et seules les propositions cochées le sont. */
export type ReviewAnswer = { id: number | null; content: string; selected: boolean; correct: boolean | null }

type ReviewQuestionInput = Pick<ReviewQuestion, "id" | "number" | "content" | "explanation" | "correct" | "answers"> &
  Partial<
    Pick<
      ReviewQuestion,
      | "questionType"
      | "responseText"
      | "pairs"
      | "solution"
      | "numericTolerance"
      | "unanswered"
      | "points"
      | "unit"
      | "criteria"
      | "blankResponses"
      | "blankResults"
      | "blankSolutions"
      | "hinted"
      | "blanks"
    >
  >

/**
 * correct : verdict de la tentative (null sans tentative) ; unanswered : la question est restée vide à la copie (« Sans réponse », jamais
 * « Faux », UDR-0138 §3.4). « Ton choix » par type (ADR-0091 §4.4) : answers (propositions d'un choix, étapes d'un ordre dans l'ordre de
 * l'élève), responseText (trous, nombre), pairs (relier). solution, numericTolerance, criteria (grille) et blankSolutions ne sont remplis
 * qu'avec reveal ; de même explanation pour une réponse rédigée ou du cahier, dont c'est le corrigé type.
 * Plusieurs cases : la réponse de l'élève (blankResponses) et son verdict (blankResults) par case. hinted : l'indice a été ouvert.
 */
export class ReviewQuestion {
  readonly id: number
  readonly number: number
  readonly content: string
  readonly explanation: string | null
  readonly correct: boolean | null
  readonly answers: ReviewAnswer[]
  readonly questionType: string
  readonly responseText: string | null
  readonly pairs: SessionPlayPair[]
  readonly solution: string[]
  readonly numericTolerance: number | null
  readonly unanswered: boolean
  readonly points: number
  readonly unit: string | null
  readonly criteria: string[]
  readonly blankResponses: string[]
  readonly blankResults: boolean[]
  readonly blankSolutions: string[][]
  readonly hinted: boolean
  readonly blanks: number

  constructor(input: ReviewQuestionInput) {
    this.id = input.id
    this.number = input.number
    this.content = input.content
    this.explanation = input.explanation
    this.correct = input.correct
    this.answers = input.answers
    this.questionType = input.questionType ?? "single_choice"
    this.responseText = input.responseText ?? null
    this.pairs = input.pairs ?? []
    this.solution = input.solution ?? []
    this.numericTolerance = input.numericTolerance ?? null
    this.unanswered = input.unanswered ?? false
    this.points = input.points ?? 1
    this.unit = input.unit ?? null
    this.criteria = input.criteria ?? []
    this.blankResponses = input.blankResponses ?? []
    this.blankResults = input.blankResults ?? []
    this.blankSolutions = input.blankSolutions ?? []
    this.hinted = input.hinted ?? false
    this.blanks = input.blanks ?? 1
  }

  get kindName() {
    return Question.kindNameFor(this.questionType)
  }
  get isAutoGraded(): boolean {
    return Question.kindFor(this.questionType)?.AUTO_GRADED ?? false
  }
  /** Le nombre de cases de la question, pas celui des verdicts : une copie laissée vide n'en enregistre aucun. */
  get isMultiBlank(): boolean {
    return this.blanks > 1
  }
  /** La part de la question que sa réponse rapporte, de 0 à 1 : la règle que la clôture applique à la note. */
  get share(): number {
    const [numerator, denominator] = Grading.shareOf({ blanks: this.blanks, correct: this.correct, blankResults: this.blankResults })
    return numerator / denominator
  }
  get earnedPoints(): number {
    return this.points * this.share
  }
}

/**
 * badgeLevel : la médaille de CETTE session (Grading.sessionMedal), null pour une copie vide, jamais celle que l'élève détient sur
 * l'exercice : un Or qui refait à 20 % lit Bronze. earnedNow : cette session a enregistré la médaille et son score atteint 10/20.
 * progress : null à la première session, remédiation comprise (UDR-0073). gapOutcome : l'effet de cette session sur sa fiche (UDR-0120).
 * receivedAt : l'heure de réception d'une copie rendue hors ligne, null pour une copie rendue en ligne. packDeliveredAt : la première
 * remise du corrigé hors ligne quand cette copie d'un devoir l'a suivie (UDR-0170 §3.8). essential : null pour un exercice de toute la
 * leçon ; courseSlug : le cours, toujours là (le retour à la leçon). statementBlocks : le sujet en blocs (ADR-0115), null sans blocs.
 */
export type SessionResultRow = {
  sessionPublicId: string
  studentId: number
  studentName: string
  exercise: { publicId: string; title: string; statementBlocks: unknown }
  essential: { slug: string; name: string; courseSlug: string } | null
  courseSlug: string
  scorePercent: number
  gradeOn20: number
  correctCount: number
  questionCount: number
  mastery: Mastery
  badgeLevel: BadgeLevel | null
  earnedNow: boolean
  progress: SessionResultProgress | null
  review: ReviewQuestion[]
  gapOutcome: GapOutcomeKind | null
  appreciation: Appreciation
  points: SessionResultPoints
  completedAt: Date | null
  receivedAt: Date | null
  packDeliveredAt: Date | null
}

type ElementRow = { id: number; content: string; matchContent: string | null; blank: number; correct: boolean }
type AttemptRow = {
  correct: boolean | null
  selectedIds: number[]
  responseText: string | null
  unanswered: boolean
  blankResponses: string[]
  blankResults: boolean[]
}
const NO_ATTEMPT: AttemptRow = {
  correct: null,
  selectedIds: [],
  responseText: null,
  unanswered: false,
  blankResponses: [],
  blankResults: [],
}

const kindIs = (questionType: string, kinds: readonly string[]): boolean => kinds.includes(Question.kindNameFor(questionType) ?? "")
// Types dont les éléments sont lus même sans reveal : la réponse de l'élève est faite de ces éléments.
const ELEMENT_KINDS = ["ordering", "matching"]
// Types dont la réponse est une proposition cochée ou choisie, et types sans élément ni proposition.
const CHOICE_KINDS = ["choice", "select"]
const WRITTEN_KINDS = ["written", "notebook"]
const BLANK_KINDS = ["numeric", "fill_blank", "select"]

export class SessionResultQuery {
  /** reveal : décidé en amont par RevealCorrectionPolicy. */
  async call({ publicId, reveal }: { publicId: string; reveal: boolean }): Promise<SessionResultRow | null> {
    const session = await db()
      .selectFrom("exercise_sessions")
      .innerJoin("users", "users.id", "exercise_sessions.student_id")
      .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .leftJoin("essentials", "essentials.id", "exercises.essential_id")
      .where("exercise_sessions.public_id", "=", publicId)
      .select([
        "exercise_sessions.id",
        "exercise_sessions.public_id",
        "exercise_sessions.student_id",
        "users.first_name",
        "users.last_name",
        "exercise_sessions.score_percent",
        "exercise_sessions.correct_count",
        "exercise_sessions.question_count",
        "exercises.id as exercise_id",
        "exercises.public_id as exercise_public_id",
        "exercises.title",
        "exercises.statement_blocks",
        "essentials.slug as essential_slug",
        "essentials.name as essential_name",
        "courses.slug as course_slug",
        "exercise_sessions.completed_at",
        "exercise_sessions.kind",
        "exercise_sessions.knowledge_gap_id",
        "exercise_sessions.hinted_question_ids",
        "exercise_sessions.received_at",
        Medals.EARNED_SQL.as("earned"),
        OfflinePackMark.SESSION_COLUMN.as("pack_delivered_at"),
      ])
      // La page de résultat n'existe que pour une session terminée, qui a toujours un score (contrainte completed_has_score).
      .$narrowType<{ score_percent: number }>()
      .executeTakeFirst()
    if (!session) return null

    const { id, score_percent: scorePercent, essential_slug, essential_name, course_slug: courseSlug } = session
    const review = await reviewOf(id, session.exercise_id, reveal, session.hinted_question_ids)
    return {
      sessionPublicId: session.public_id,
      studentId: session.student_id,
      studentName: `${session.first_name} ${session.last_name}`,
      exercise: { publicId: session.exercise_public_id, title: session.title, statementBlocks: session.statement_blocks },
      essential: essential_slug !== null && essential_name !== null ? { slug: essential_slug, name: essential_name, courseSlug } : null,
      courseSlug,
      scorePercent,
      gradeOn20: Grading.gradeOn20(scorePercent),
      correctCount: session.correct_count,
      questionCount: session.question_count,
      mastery: Grading.masteryFor(scorePercent),
      badgeLevel: Grading.sessionMedal(scorePercent, { earned: session.earned }),
      earnedNow: await earnedNow(id, scorePercent),
      progress: await progress(id, session.student_id, session.exercise_id),
      review,
      gapOutcome: await gapOutcome(id, session.kind, session.knowledge_gap_id),
      // ADR-0115 : « à revoir » = question corrigée automatiquement, fausse ou sans réponse. Elle se lit sur la note affichée.
      appreciation: Appreciation.for({
        scorePercent,
        outcomes: review.map((question) => [question.number, question.isAutoGraded, question.correct === true]),
        essentialName: essential_name,
      }),
      points: pointsOf(review),
      completedAt: session.completed_at,
      receivedAt: session.received_at,
      packDeliveredAt: session.pack_delivered_at,
    }
  }

  /**
   * Fait teaches_student de ReadSessionPolicy : l'élève est encore inscrit dans une classe active de l'enseignant, de
   * son établissement courant (ADR-0094 §10 : un élève d'un autre de ses établissements n'existe pas, même par l'adresse).
   */
  async teachesStudent(input: { studentId: number; teacherId: number; schoolId: number | null }): Promise<boolean> {
    const found = await db()
      .selectFrom("classroom_students")
      .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
      .where("classroom_students.student_id", "=", input.studentId)
      .where("classroom_students.left_at", "is", null)
      .where("classrooms.status", "=", "active")
      .where("classrooms.school_id", "=", input.schoolId)
      .where("classroom_students.classroom_id", "in", (eb) =>
        eb.selectFrom("teacher_classrooms").where("teacher_id", "=", input.teacherId).select("classroom_id"),
      )
      .select("classroom_students.id")
      .limit(1)
      .executeTakeFirst()
    return found !== undefined
  }
}

/** UDR « Bronze sans fête sous 48 % » : décernée par cette session et score au seuil de réussite. */
async function earnedNow(sessionId: number, scorePercent: number): Promise<boolean> {
  if (!Grading.reaches(scorePercent, Grading.PASS_THRESHOLD)) return false
  const badge = await db()
    .selectFrom("exercise_badges")
    .where("exercise_session_id", "=", sessionId)
    .select("id")
    .limit(1)
    .executeTakeFirst()
  return badge !== undefined
}

/** ADR cases §6 : en fractions de points, montrés en décimal (15 chiffres, comme en Ruby) ; une seule case rapporte tout ou rien. */
function pointsOf(review: ReviewQuestion[]): SessionResultPoints {
  const graded = review.filter((question) => question.isAutoGraded)
  const manual = review.filter((question) => !question.isAutoGraded)
  const sum = (questions: ReviewQuestion[], pointsIn: (question: ReviewQuestion) => number): number =>
    questions.reduce((total, question) => total + pointsIn(question), 0)
  return {
    earned: Number(sum(graded, (question) => question.earnedPoints).toPrecision(15)),
    graded: sum(graded, (question) => question.points),
    manual: sum(manual, (question) => question.points),
    weighted: review.some((question) => question.points !== 1 || question.isMultiBlank),
  }
}

/**
 * Historique de l'élève sur l'exercice, toutes classes et assignations confondues : ses sessions terminées, standard et remédiation,
 * jusqu'à celle-ci incluse, dans l'ordre (completed_at, id). Une seule requête. Une remédiation fait l'exercice : sous 50 %, la session
 * suivante de la fiche en est une (ADR-0043), et c'est le progrès à montrer. La borne se lit en base : une date JavaScript perdrait les
 * microsecondes, et la session elle-même.
 */
async function progress(sessionId: number, studentId: number, exerciseId: number): Promise<SessionResultProgress | null> {
  const sessions = await db()
    .selectFrom("exercise_sessions")
    .where("student_id", "=", studentId)
    .where("exercise_id", "=", exerciseId)
    .where("status", "=", "completed")
    .where(
      sql<boolean>`(exercise_sessions.completed_at, exercise_sessions.id) <=
        (SELECT upto.completed_at, upto.id FROM exercise_sessions upto WHERE upto.id = ${sessionId})`,
    )
    .orderBy("completed_at")
    .orderBy("id")
    .select(["score_percent as score", Medals.EARNED_SQL.as("earned")])
    .$narrowType<{ score: number }>()
    .execute()
  const [first, last] = [sessions.at(0), sessions.at(-1)]
  if (sessions.length < 2 || !first || !last) return null

  // La médaille de chaque session, comme badgeLevel : une copie vide ou presque vide n'en a aucune.
  const medals = sessions.map(({ score, earned }) => Grading.sessionMedal(score, { earned }))
  const won = medals.filter((medal) => medal !== null)
  const scores = sessions.map(({ score }) => score)
  return {
    trend: Comprehension.trendFor(scores),
    firstGrade: Grading.gradeOn20(first.score),
    bestGrade: Grading.gradeOn20(Math.max(...scores)),
    currentGrade: Grading.gradeOn20(last.score),
    firstMedal: won[0] ?? null,
    bestMedal: Grading.BADGE_ORDER.findLast((level) => won.includes(level)) ?? null,
    currentMedal: medals.at(-1) ?? null,
    medalDebut: (medals.at(-1) ?? null) !== null && won.length === 1,
  }
}

/**
 * Une requête : la lacune que la session a ouverte, sinon levée, sinon ciblée (ADR-0101 §6). Le résultat suit
 * resolved_by_session_id, pas knowledge_gap_id : deux onglets peuvent lever une autre lacune que celle ciblée.
 */
async function gapOutcome(sessionId: number, sessionKind: string, knowledgeGapId: number | null): Promise<GapOutcomeKind | null> {
  const gaps = await db()
    .selectFrom("knowledge_gaps")
    .where((eb) =>
      eb.or([eb("source_session_id", "=", sessionId), eb("resolved_by_session_id", "=", sessionId), eb("id", "=", knowledgeGapId)]),
    )
    .select(["id", "status", "source_session_id as sourceSessionId", "resolved_by_session_id as resolvedBySessionId"])
    .execute()
  const gap =
    gaps.find((row) => row.sourceSessionId === sessionId) ?? gaps.find((row) => row.resolvedBySessionId === sessionId) ?? gaps[0] ?? null
  return GapOutcome.call({ sessionId, sessionKind, knowledgeGapId, gap })
}

async function reviewOf(sessionId: number, exerciseId: number, reveal: boolean, hintedIds: number[]): Promise<ReviewQuestion[]> {
  const questions = await db()
    .selectFrom("questions")
    .where("exercise_id", "=", exerciseId)
    .orderBy("position")
    .orderBy("id")
    .select(["id", "content", "explanation", "question_type as questionType", "points", "unit", "criteria"])
    .$if(reveal, (query) => query.select("numeric_tolerance"))
    .execute()
  const rows = await db()
    .selectFrom("question_attempts")
    .where("exercise_session_id", "=", sessionId)
    .select([
      "question_id as questionId",
      "correct",
      "selected_answer_ids as selectedIds",
      "response_text as responseText",
      "unanswered",
      "blank_responses as blankResponses",
      "blank_results as blankResults",
    ])
    .execute()
  const attempts = new Map(rows.map((attempt) => [attempt.questionId, attempt]))
  const idsOf = (kinds: readonly string[]): number[] => questions.filter((q) => kindIs(q.questionType, kinds)).map((q) => q.id)

  const choiceIds = idsOf(CHOICE_KINDS)
  const answers = reveal ? await allAnswers(choiceIds, attempts) : await selectedAnswers(choiceIds, attempts)
  const blanks = await blankCounts(idsOf(BLANK_KINDS))
  // L'ordre et relier se lisent toujours ; avec reveal, les trous, le nombre et la liste (leurs cases et réponses acceptées).
  const elements = await elementsOf(idsOf(reveal ? [...ELEMENT_KINDS, ...BLANK_KINDS] : ELEMENT_KINDS), reveal)
  return questions.map((question, index) => {
    const { selectedIds, ...attempt }: AttemptRow = attempts.get(question.id) ?? NO_ATTEMPT
    const rows = elements.get(question.id) ?? []
    return new ReviewQuestion({
      ...question,
      number: index + 1,
      correct: attempt.correct,
      responseText: attempt.responseText,
      unanswered: attempt.unanswered,
      blankResponses: attempt.blankResponses,
      blankResults: attempt.blankResults,
      // Le corrigé type d'une réponse rédigée ou du cahier ne se rend qu'avec reveal ; la grille aussi.
      explanation: reveal || !kindIs(question.questionType, WRITTEN_KINDS) ? question.explanation : null,
      criteria: reveal ? question.criteria : [],
      answers: answers.get(question.id) ?? [],
      blanks: blanks.get(question.id) ?? 1,
      hinted: hintedIds.includes(question.id),
      blankSolutions: reveal ? blankSolutions(question.questionType, rows) : [],
      ...kindReview(question.questionType, rows, selectedIds, reveal, question.numeric_tolerance ?? null),
    })
  })
}

/**
 * Le nombre de cases de chaque question qui juge case par case (la plus haute case + 1), lu sur les propositions seules : sans reveal,
 * ni leur texte ni leur correction ne sortent. { question_id => nombre }
 */
async function blankCounts(questionIds: number[]): Promise<Map<number, number>> {
  if (questionIds.length === 0) return new Map()
  const rows = await db()
    .selectFrom("answers")
    .where("question_id", "in", questionIds)
    .groupBy("question_id")
    .select(["question_id as questionId", sql<number>`MAX(blank)`.as("last")])
    .execute()
  return new Map(rows.map((row) => [row.questionId, row.last + 1]))
}

/**
 * Les réponses acceptées de chaque case, dans l'ordre des cases, pour une question à plusieurs cases (sinon []) ; une liste ne
 * garde que la proposition correcte de chaque case.
 */
function blankSolutions(questionType: string, rows: ElementRow[]): string[][] {
  if (!kindIs(questionType, BLANK_KINDS) || !rows.some((row) => row.blank > 0)) return []

  const accepted = kindIs(questionType, ["select"]) ? (row: ElementRow) => row.correct : () => true
  return [...Map.groupBy(rows, (row) => row.blank)]
    .sort(([a], [b]) => a - b)
    .map(([, group]) => group.filter(accepted).map((row) => row.content))
}

/** Les éléments des nouveaux types, une requête ; case et correction seulement avec reveal. { question_id => éléments } */
async function elementsOf(questionIds: number[], reveal: boolean): Promise<Map<number, ElementRow[]>> {
  if (questionIds.length === 0) return new Map()
  const rows = await db()
    .selectFrom("answers")
    .where("question_id", "in", questionIds)
    .orderBy("question_id")
    .orderBy("position")
    .orderBy("id")
    .select(["question_id as questionId", "id", "content", "match_content as matchContent"])
    .$if(reveal, (query) => query.select(["blank", "correct"]))
    .execute()
  return Map.groupBy(
    rows.map((row) => ({ ...row, blank: row.blank ?? 0, correct: row.correct ?? false })),
    (row) => row.questionId,
  )
}

/** « Ton choix » de l'élève, et la solution pour qui a reveal (ADR-0091 §4.4). */
function kindReview(
  questionType: string,
  rows: ElementRow[],
  selectedIds: number[],
  reveal: boolean,
  tolerance: number | null,
): Partial<Pick<ReviewQuestion, "answers" | "solution" | "pairs" | "numericTolerance">> {
  switch (Question.kindNameFor(questionType)) {
    case "ordering": {
      const contents = new Map(rows.map((row) => [row.id, row.content]))
      return {
        answers: selectedIds.map((id) => ({ id: null, content: contents.get(id) ?? "", selected: true, correct: null })),
        solution: reveal ? rows.map((row) => row.content) : [],
      }
    }
    case "matching":
      return {
        pairs: selectedIds.length === 0 ? [] : studentPairs(rows, selectedIds),
        solution: reveal ? rows.map((row) => `${row.content} → ${row.matchContent ?? ""}`) : [],
      }
    case "choice":
    case "select":
    case "written":
    case "notebook":
      return {}
    default:
      return { solution: rows.map((row) => row.content), numericTolerance: tolerance }
  }
}

/** Filtrées par la base : une proposition juste que l'élève n'a pas cochée n'est jamais lue (UDR-0022, UDR-0023). */
async function selectedAnswers(questionIds: number[], attempts: Map<number, AttemptRow>): Promise<Map<number, ReviewAnswer[]>> {
  const attempted = questionIds.filter((id) => attempts.has(id))
  const selected = attempted.flatMap((id) => attempts.get(id)?.selectedIds ?? [])
  if (selected.length === 0) return new Map()
  const rows = await db()
    .selectFrom("answers")
    .where("question_id", "in", attempted)
    .where("id", "in", selected)
    .orderBy("question_id")
    .orderBy("position")
    .orderBy("id")
    .select(["question_id as questionId", "id", "content"])
    .execute()
  return reviewAnswers(rows.map((row) => ({ ...row, selected: true, correct: null })))
}

/** Une requête pour toutes les questions. */
async function allAnswers(questionIds: number[], attempts: Map<number, AttemptRow>): Promise<Map<number, ReviewAnswer[]>> {
  if (questionIds.length === 0) return new Map()
  const rows = await db()
    .selectFrom("answers")
    .where("question_id", "in", questionIds)
    .orderBy("question_id")
    .orderBy("position")
    .orderBy("id")
    .select(["question_id as questionId", "id", "content", "correct"])
    .execute()
  return reviewAnswers(rows.map((row) => ({ ...row, selected: attempts.get(row.questionId)?.selectedIds.includes(row.id) ?? false })))
}

const reviewAnswers = (rows: (ReviewAnswer & { questionId: number })[]): Map<number, ReviewAnswer[]> =>
  new Map(
    [...Map.groupBy(rows, (row) => row.questionId)].map(([questionId, group]) => [
      questionId,
      group.map(({ questionId: _, ...row }) => row),
    ]),
  )
