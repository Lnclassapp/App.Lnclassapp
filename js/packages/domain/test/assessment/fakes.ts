import type { Event, EventName } from "../../src/analytics/entities/event.ts"
import type { EventLogPort } from "../../src/analytics/ports/event-log-port.ts"
import { Answer } from "../../src/assessment/entities/answer.ts"
import type { Badge } from "../../src/assessment/entities/badge.ts"
import { Exercise, type ExerciseFields } from "../../src/assessment/entities/exercise.ts"
import { ExerciseSession, type ExerciseSessionFields, type NewExerciseSession } from "../../src/assessment/entities/exercise-session.ts"
import { KnowledgeGap } from "../../src/assessment/entities/knowledge-gap.ts"
import { Question, type QuestionFields } from "../../src/assessment/entities/question.ts"
import { QuestionAttempt } from "../../src/assessment/entities/question-attempt.ts"
import type { BadgeRepositoryPort } from "../../src/assessment/ports/badge-repository-port.ts"
import type { ExerciseRepositoryPort } from "../../src/assessment/ports/exercise-repository-port.ts"
import type { CopyAttempt, ExerciseSessionRepositoryPort } from "../../src/assessment/ports/exercise-session-repository-port.ts"
import type { KnowledgeGapRepositoryPort } from "../../src/assessment/ports/knowledge-gap-repository-port.ts"
import type { OfflinePackClaims, OfflinePackSignerPort } from "../../src/assessment/ports/offline-pack-signer-port.ts"
import { Access, type AccessStatus } from "../../src/billing/entities/access.ts"
import { Assignable } from "../../src/classroom/entities/assignable.ts"
import { Assignment, type AssignmentFields } from "../../src/classroom/entities/assignment.ts"
import { Membership } from "../../src/classroom/entities/membership.ts"
import type { PushPassPort } from "../../src/communication/ports/push-pass-port.ts"
import { Actor, type ActorFields } from "../../src/identity/entities/actor.ts"
import type { AuditEntry } from "../../src/identity/ports/audit-log-port.ts"
import type { Result } from "../../src/shared/result.ts"
import { immediateTransaction, type TransactionPort } from "../../src/shared/transaction-port.ts"

export const EXERCISE_ID = 40
export const EXERCISE = "ExErCiCe000040"
export const SESSION_ID = 5
export const SESSION = "SeSsIoN0000005"
export const STUDENT_ID = 7
export const ESSENTIAL_ID = 9
export const CLASSROOM_ID = 3
const STARTED_AT = new Date("2026-09-25T11:00:00Z")
const DAY = 86_400_000

export const secondsAfter = (at: Date, seconds: number): Date => new Date(at.getTime() + seconds * 1000)

export const actor = (role: string, fields: Partial<ActorFields> = {}): Actor =>
  new Actor({ userId: STUDENT_ID, role, teamRole: role === "team" ? "content" : null, ...fields })
export const student = actor("student")

/** Une proposition par ligne : [id, texte, juste, case, texte relié]. */
type AnswerRow = readonly [id: number, content: string, correct: boolean, blank?: number, matchContent?: string | null]
export const answers = (rows: readonly AnswerRow[]): Answer[] =>
  rows.map(([id, content, correct, blank = 0, matchContent = null], index) => {
    return new Answer({ id, position: index + 1, content, correct, blank, matchContent })
  })

export const question = (
  id: number,
  questionType: string,
  rows: readonly AnswerRow[] = [],
  fields: Partial<QuestionFields> = {},
): Question => new Question({ id, position: id, content: `Q${id}`, explanation: null, questionType, answers: answers(rows), ...fields })

export const exercise = (questions: readonly Question[], fields: Partial<ExerciseFields> = {}): Exercise =>
  new Exercise({
    id: EXERCISE_ID,
    publicId: EXERCISE,
    courseId: 3,
    essentialId: ESSENTIAL_ID,
    title: "Méiose",
    exerciseType: "fixation",
    status: "published",
    parentsPublished: true,
    questions,
    ...fields,
  })

export const session = (fields: Partial<ExerciseSessionFields> = {}): ExerciseSession =>
  new ExerciseSession({
    id: SESSION_ID,
    publicId: SESSION,
    studentId: STUDENT_ID,
    exerciseId: EXERCISE_ID,
    status: "started",
    questionCount: 3,
    answeredCount: 0,
    correctCount: 0,
    progressPercent: 0,
    scorePercent: null,
    kind: "standard",
    knowledgeGapId: null,
    classroomAssignmentId: null,
    startedAt: STARTED_AT,
    completedAt: null,
    ...fields,
  })

export const gap = (fields: Partial<KnowledgeGap> = {}): KnowledgeGap =>
  new KnowledgeGap({ id: 70, studentId: STUDENT_ID, essentialId: ESSENTIAL_ID, status: "pending", failedSessionsCount: 1, ...fields })

export const membership = (classroomStatus = "active", classroomId = CLASSROOM_ID): Membership =>
  new Membership({ classroomId, studentId: STUDENT_ID, primary: true, joinedAt: STARTED_AT, leftAt: null, classroomStatus })

export const assignment = ({ key = EXERCISE, exerciseId = EXERCISE_ID, ...fields }: AssignmentOptions = {}): Assignment =>
  new Assignment({
    id: 55,
    publicId: "AsSiGn00000001",
    classroomId: CLASSROOM_ID,
    status: "active",
    assignedById: 2,
    assignedAt: STARTED_AT,
    archivedAt: null,
    assignable: new Assignable({ type: "Exercise", id: exerciseId, key }),
    ...fields,
  })
type AssignmentOptions = Partial<AssignmentFields> & { key?: string; exerciseId?: number }

/** Le refus d'un résultat : [code, erreurs]. */
export const refusal = (result: Result<unknown>): unknown => (result.ok ? "accepté" : [result.code, result.errors])
export const codeOf = (result: Result<unknown>): string => (result.ok ? "accepté" : result.code)

export function okValue<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`refus inattendu : ${JSON.stringify(refusal(result))}`)
  return result.value
}

export function only<T>(list: readonly T[]): T {
  const [item] = list
  if (item === undefined || list.length > 1) throw new Error(`un seul élément attendu, ${list.length} reçus`)
  return item
}

/** Exécute le bloc et retient ce qui l'aurait annulé. */
export class FakeTransaction implements TransactionPort {
  calls = 0
  readonly rolledBack: unknown[] = []
  attempt = immediateTransaction.attempt
  attemptWithCause = immediateTransaction.attemptWithCause

  async call<T>(block: () => Promise<T>): Promise<T> {
    this.calls += 1
    try {
      return await block()
    } catch (error) {
      this.rolledBack.push(error)
      throw error
    }
  }
}

/** Ignore un doublon (name, dedupKey) comme le repository. failNext : la prochaine écriture rend false et ne garde rien. */
export class FakeEventLog implements EventLogPort {
  readonly events: Event[] = []
  failNext = false

  async record({ event }: { event: Event }): Promise<boolean> {
    if (this.failNext) {
      this.failNext = false
      return false
    }
    this.#write(event)
    return true
  }

  async recordMany({ events }: { events: readonly Event[] }): Promise<number> {
    return events.filter((event) => this.#write(event)).length
  }

  named(name: EventName): Event[] {
    return this.events.filter((event) => event.name === name)
  }

  #write(event: Event): boolean {
    if (event.dedupKey !== null && this.named(event.name).some(({ dedupKey }) => dedupKey === event.dedupKey)) return false
    this.events.push(event)
    return true
  }
}

export class FakePushPass implements PushPassPort {
  requests = 0

  async request(): Promise<void> {
    this.requests += 1
  }
}

export class FakeAudit {
  readonly entries: AuditEntry[] = []

  async record(entry: AuditEntry): Promise<boolean> {
    this.entries.push(entry)
    return true
  }
}

export class FakeExercises implements Pick<ExerciseRepositoryPort, "findByPublicId" | "find" | "lock" | "correctText" | "transition"> {
  stored: Exercise[]
  readonly locked: number[] = []
  readonly corrected: Exercise[] = []
  readonly transitions: unknown[] = []

  constructor(...stored: Exercise[]) {
    this.stored = stored
  }

  async findByPublicId({ publicId }: { publicId: string }): Promise<Exercise | null> {
    return this.stored.find((row) => row.publicId === publicId) ?? null
  }

  async find({ id }: { id: number }): Promise<Exercise | null> {
    return this.stored.find((row) => row.id === id) ?? null
  }

  async lock({ id }: { id: number }): Promise<boolean> {
    this.locked.push(id)
    return true
  }

  async correctText({ exercise: corrected }: { exercise: Exercise }): Promise<boolean> {
    this.corrected.push(corrected)
    return true
  }

  async transition({ id, to, at }: { id: number; to: "published" | "archived"; at: Date }): Promise<boolean> {
    this.transitions.push([id, to, at])
    this.stored = this.stored.map((row) => (row.id === id ? new Exercise({ ...row, status: to }) : row))
    return true
  }
}

type Key = { studentId: number; exerciseId: number }

/** Une seule session ouverte par couple (élève, exercice), une seule copie par identifiant de l'appareil, comme les index de la base. */
export class FakeSessions implements ExerciseSessionRepositoryPort {
  rows: ExerciseSession[]
  readonly given: QuestionAttempt[] = []
  /** Les méthodes appelées, dans l'ordre, avec ce qu'elles verrouillent ou lisent. */
  readonly calls: unknown[] = []
  readonly received = new Map<string, { session: ExerciseSession; receivedAt: Date }>()

  constructor(...rows: ExerciseSession[]) {
    this.rows = rows
  }

  async findByPublicId({ publicId, lock = false }: { publicId: string; lock?: boolean }): Promise<ExerciseSession | null> {
    this.calls.push(["findByPublicId", lock])
    return this.rows.find((row) => row.publicId === publicId) ?? null
  }

  async startedFor(key: Key): Promise<ExerciseSession | null> {
    return this.#of(key).find((row) => row.isStarted) ?? null
  }

  async start({ session: fresh }: { session: NewExerciseSession }): Promise<ExerciseSession> {
    return (await this.startedFor(fresh)) ?? this.#insert(fresh)
  }

  async abandon({ id }: { id: number }): Promise<boolean> {
    return this.#change(id, { status: "abandoned" })
  }

  async complete({ id, scorePercent, at }: { id: number; scorePercent: number; at: Date }): Promise<boolean> {
    return this.#change(id, { status: "completed", scorePercent, completedAt: at })
  }

  async recordAttempt(): Promise<"recorded"> {
    throw new Error("aucun cas d'usage n'enregistre une tentative seule")
  }

  async recordCopy({
    sessionId,
    attempts,
    at,
  }: {
    sessionId: number
    attempts: readonly CopyAttempt[]
    at: Date
  }): Promise<"ok" | "duplicate"> {
    if (this.given.some((row) => row.sessionId === sessionId)) return "duplicate"
    this.#keep(sessionId, attempts, at)
    return "ok"
  }

  async recordHint({ sessionId, questionId }: { sessionId: number; questionId: number }): Promise<"recorded" | "already_opened"> {
    const opened = this.rows.find((row) => row.id === sessionId)?.hintedQuestionIds ?? []
    if (opened.includes(questionId)) return "already_opened"
    this.#change(sessionId, { hintedQuestionIds: [...opened, questionId] })
    return "recorded"
  }

  async attempts({ sessionId }: { sessionId: number }): Promise<QuestionAttempt[]> {
    return this.given.filter((row) => row.sessionId === sessionId)
  }

  async lockRestartWindow(key: Key): Promise<void> {
    this.calls.push(["lockRestartWindow", key])
  }

  async recentCompletions(key: Key): Promise<Date[]> {
    this.calls.push(["recentCompletions", key])
    const ends = this.#of(key).flatMap(({ isCompleted, completedAt }) => (isCompleted && completedAt ? [completedAt] : []))
    return ends.sort((a, b) => b.getTime() - a.getTime()).slice(0, 3)
  }

  async recentCompletionsByExercise(): Promise<Map<number, Date[]>> {
    throw new Error("lu par l'accueil seulement")
  }

  async findByClientCopyId(input: { studentId: number; clientCopyId: string }): Promise<ExerciseSession | null> {
    return this.received.get(`${input.studentId}|${input.clientCopyId}`)?.session ?? null
  }

  async recordOfflineCopy(input: {
    session: NewExerciseSession
    attempts: readonly CopyAttempt[]
    clientCopyId: string
    receivedAt: Date
  }): Promise<ExerciseSession | "duplicate"> {
    const key = `${input.session.studentId}|${input.clientCopyId}`
    if (this.received.has(key)) return "duplicate"
    const stored = this.#insert(input.session)
    this.#keep(stored.id, input.attempts, input.receivedAt)
    this.received.set(key, { session: stored, receivedAt: input.receivedAt })
    return stored
  }

  #of({ studentId, exerciseId }: Key): ExerciseSession[] {
    return this.rows.filter((row) => row.studentId === studentId && row.exerciseId === exerciseId)
  }

  #insert(fresh: NewExerciseSession): ExerciseSession {
    const stored = session({ ...fresh, id: this.rows.length + 100, publicId: `new${this.rows.length}` })
    this.rows.push(stored)
    return stored
  }

  #change(id: number, changes: Partial<ExerciseSessionFields>): boolean {
    this.rows = this.rows.map((row) => (row.id === id ? row.with(changes) : row))
    return true
  }

  #keep(sessionId: number, attempts: readonly CopyAttempt[], answeredAt: Date): void {
    this.given.push(...attempts.map((attempt) => new QuestionAttempt({ ...attempt, sessionId, answeredAt })))
  }
}

export class FakeBadges implements BadgeRepositoryPort {
  current: Badge | null
  readonly upserts: Badge[] = []

  constructor(current: Badge | null = null) {
    this.current = current
  }

  async find({ studentId, exerciseId }: Key): Promise<Badge | null> {
    return this.current?.studentId === studentId && this.current.exerciseId === exerciseId ? this.current : null
  }

  async upsert({ badge }: { badge: Badge }): Promise<Badge> {
    this.upserts.push(badge)
    this.current = badge
    return badge
  }
}

/** Retient chaque écriture sous la forme [méthode, valeurs]. */
export class FakeGaps implements KnowledgeGapRepositoryPort {
  stored: KnowledgeGap | null
  readonly calls: [string, unknown][] = []

  constructor(stored: KnowledgeGap | null = null) {
    this.stored = stored
  }

  async pendingFor({ studentId, essentialId }: { studentId: number; essentialId: number | null }): Promise<KnowledgeGap | null> {
    const found = this.stored
    return found?.isPending && found.studentId === studentId && found.essentialId === essentialId ? found : null
  }

  async find({ id }: { id: number }): Promise<KnowledgeGap | null> {
    return this.stored?.id === id ? this.stored : null
  }

  async open(input: { studentId: number; essentialId: number; sourceSessionId: number; at: Date }): Promise<KnowledgeGap> {
    this.calls.push(["open", input])
    this.stored = gap({ studentId: input.studentId, essentialId: input.essentialId })
    return this.stored
  }

  async increment(input: { id: number }): Promise<boolean> {
    this.calls.push(["increment", input])
    return true
  }

  async resolve(input: { id: number; status: "remediated" | "self_corrected"; sessionId: number; at: Date }): Promise<boolean> {
    this.calls.push(["resolve", input])
    this.stored = gap({ status: input.status })
    return true
  }
}

export const memberships = (stored: Membership | null) => ({
  primaryFor: async ({ studentId }: { studentId: number }) => (stored?.studentId === studentId ? stored : null),
})

export const assignments = (...stored: Assignment[]) => ({
  findByPublicId: async ({ publicId }: { publicId: string }) => stored.find((row) => row.publicId === publicId) ?? null,
  activeFor: async ({ classroomId, assignable: { type, id, key } }: { classroomId: number; assignable: Assignable }) =>
    stored.find(
      ({ isActive, assignable, ...row }) =>
        isActive && row.classroomId === classroomId && assignable.type === type && assignable.id === id && assignable.key === key,
    ) ?? null,
})

export const access = (status: AccessStatus = "free") => ({
  call: async () => new Access({ status, daysLeft: status === "free" ? 3 : 0, subscribedUntil: null }),
})

/** Un jeton par signature, valable 30 jours à partir de l'heure où il est signé (now). */
export class FakeSigner implements OfflinePackSignerPort {
  now: Date
  readonly #signed = new Map<string, { claims: OfflinePackClaims; expiresAt: Date }>()

  constructor(now: Date) {
    this.now = now
  }

  async sign(claims: OfflinePackClaims): Promise<string> {
    const token = `jeton-${this.#signed.size + 1}`
    this.#signed.set(token, { claims, expiresAt: new Date(this.now.getTime() + 30 * DAY) })
    return token
  }

  async verify({ token }: { token: string }): Promise<OfflinePackClaims | null> {
    const signed = this.#signed.get(token)
    return signed && this.now <= signed.expiresAt ? signed.claims : null
  }

  async isExpired({ token }: { token: string }): Promise<boolean> {
    const signed = this.#signed.get(token)
    return signed !== undefined && this.now > signed.expiresAt
  }
}
