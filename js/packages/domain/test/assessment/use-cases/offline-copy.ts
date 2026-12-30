import { OfflineCopyInput } from "../../../src/assessment/dtos/offline-copy-input.ts"
import type { Exercise } from "../../../src/assessment/entities/exercise.ts"
import type { KnowledgeGap } from "../../../src/assessment/entities/knowledge-gap.ts"
import { StartSessionPolicy } from "../../../src/assessment/policies/start-session-policy.ts"
import { SyncOfflineCopy } from "../../../src/assessment/use-cases/sync-offline-copy.ts"
import type { Assignment } from "../../../src/classroom/entities/assignment.ts"
import type { Membership } from "../../../src/classroom/entities/membership.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  access,
  assignments,
  EXERCISE,
  EXERCISE_ID,
  FakeBadges,
  type FakeEventLog,
  FakeExercises,
  FakeGaps,
  FakePushPass,
  FakeSessions,
  FakeSigner,
  FakeTransaction,
  memberships,
  STUDENT_ID,
  secondsAfter,
  student,
} from "../fakes.ts"

export const NOW = new Date("2026-12-02T12:00:00Z")
/** L'heure d'émission du paquet. */
export const ISSUED = secondsAfter(NOW, -3600)
export const UUID = "3f2b8a1e-5c4d-4e6f-9a7b-1c2d3e4f5a6b"

type Options = {
  sessions?: FakeSessions
  pending?: KnowledgeGap
  member?: Membership | null
  assigned?: Assignment[]
  blocked?: boolean
  log?: FakeEventLog | null
  /** L'empreinte courante ; par défaut, les questions telles qu'elles sont. */
  currentDigest?: (exercise: Exercise) => string
}
type Signing = { studentId?: number; exerciseId?: number; issuedAt?: Date; signedAt?: Date }

export const digestOf = (exercise: Exercise): string => JSON.stringify(exercise.questions)

/** Un élève, l'exercice de son paquet, et l'envoi de la copie rangée par l'appareil. */
export function offline(exercise: Exercise, options: Options = {}) {
  const { sessions = new FakeSessions(), member = null, assigned = [], blocked = false, log = null, currentDigest = digestOf } = options
  const exercises = new FakeExercises(exercise)
  const gaps = new FakeGaps(options.pending)
  const badges = new FakeBadges()
  const pushPass = new FakePushPass()
  const signer = new FakeSigner(NOW)

  /** Le jeton du paquet servi à cet élève, pour l'exercice dans son état de départ. */
  async function token({ studentId = STUDENT_ID, exerciseId = EXERCISE_ID, issuedAt = ISSUED, signedAt = NOW }: Signing = {}) {
    signer.now = signedAt
    const signed = await signer.sign({ studentId, exerciseId, digest: digestOf(exercise), issuedAt })
    signer.now = NOW
    return signed
  }

  const useCase = new SyncOfflineCopy({
    signer,
    exercises,
    sessions,
    gaps,
    badges,
    memberships: memberships(member),
    assignments: assignments(...assigned),
    policy: new StartSessionPolicy(),
    transaction: new FakeTransaction(),
    clock: fixedClock(NOW),
    access: access(blocked ? "blocked" : "free"),
    currentDigest: async (current) => currentDigest(current),
    pushPass,
    eventLog: log,
  })

  async function sync(fields: Record<string, unknown> = {}, someone: typeof student | null = student) {
    const payload = {
      clientCopyId: UUID,
      exercisePublicId: EXERCISE,
      packToken: fields.packToken ?? (await token()),
      startedAt: secondsAfter(NOW, -1800).toISOString(),
      submittedAt: secondsAfter(NOW, -600).toISOString(),
      ...fields,
    }
    return useCase.call({ actor: someone, dto: new OfflineCopyInput(payload) })
  }

  return { sessions, exercises, gaps, badges, pushPass, token, sync }
}
