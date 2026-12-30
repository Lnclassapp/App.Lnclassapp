import { readFileSync } from "node:fs"
import type { Event } from "../../src/analytics/entities/event.ts"
import type { EventLogPort } from "../../src/analytics/ports/event-log-port.ts"
import { Material } from "../../src/catalog/entities/material.ts"
import type { TaxonomyRepositoryPort } from "../../src/catalog/ports/taxonomy-repository-port.ts"
import type { TeachingRepositoryPort } from "../../src/classroom/ports/teaching-repository-port.ts"
import { PushSubscription } from "../../src/communication/entities/push-subscription.ts"
import type { PushSubscriptionRepositoryPort } from "../../src/communication/ports/push-subscription-repository-port.ts"
import type { PhotoFile } from "../../src/identity/dtos/profile-photo-input.ts"
import { type TeacherRegistrationFields, TeacherRegistrationInput } from "../../src/identity/dtos/teacher-registration-input.ts"
import { Actor, type ActorFields } from "../../src/identity/entities/actor.ts"
import { AuditAction } from "../../src/identity/entities/audit-action.ts"
import { Invitation } from "../../src/identity/entities/invitation.ts"
import { SecretDigest } from "../../src/identity/entities/secret-digest.ts"
import { SessionState, type SessionStateFields } from "../../src/identity/entities/session-state.ts"
import { User, type UserFields } from "../../src/identity/entities/user.ts"
import { RegisterTeacherPolicy } from "../../src/identity/policies/register-teacher-policy.ts"
import type { AuditLogPort } from "../../src/identity/ports/audit-log-port.ts"
import type { InvitationRepositoryPort } from "../../src/identity/ports/invitation-repository-port.ts"
import { InviteLink, type InviteLinkRepositoryPort } from "../../src/identity/ports/invite-link-repository-port.ts"
import type { KnownDeviceRepositoryPort } from "../../src/identity/ports/known-device-repository-port.ts"
import type { LoginAttemptRepositoryPort } from "../../src/identity/ports/login-attempt-repository-port.ts"
import type { ProfilePhotoStorePort, StoredPhoto } from "../../src/identity/ports/profile-photo-store-port.ts"
import type { ReferralRepositoryPort } from "../../src/identity/ports/referral-repository-port.ts"
import type { RegistrationRepositoryPort } from "../../src/identity/ports/registration-repository-port.ts"
import type { SessionRepositoryPort } from "../../src/identity/ports/session-repository-port.ts"
import type { TeacherMaterialRepositoryPort } from "../../src/identity/ports/teacher-material-repository-port.ts"
import type { UserRepositoryPort } from "../../src/identity/ports/user-repository-port.ts"
import { RegisterTeacher } from "../../src/identity/use-cases/register-teacher.ts"
import { Drena } from "../../src/school/entities/drena.ts"
import { School } from "../../src/school/entities/school.ts"
import type { DrenaRepositoryPort } from "../../src/school/ports/drena-repository-port.ts"
import type { SchoolRepositoryPort } from "../../src/school/ports/school-repository-port.ts"
import { fixedClock } from "../../src/shared/clock.ts"
import { type Failure, failure, type Result, success } from "../../src/shared/result.ts"
import type { TransactionPort } from "../../src/shared/transaction-port.ts"

export const SECOND = 1000
export const MINUTE = 60 * SECOND
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR
/** Le code secret juste de tous les comptes des tests. */
export const RIGHT_PIN = "2468"

export const later = (at: Date, milliseconds: number): Date => new Date(at.getTime() + milliseconds)
export const digest = (value: string, key = "key"): string => SecretDigest.hmac(value, { key })

export const actor = (role: string, userId: number, fields: Partial<ActorFields> = {}): Actor => new Actor({ userId, role, ...fields })
export const user = (role: string, id: number, fields: Partial<UserFields> = {}): User => new User({ id, role, ...fields })
/** Le compte rendu par la base : le même, avec son id. */
export const saved = (account: User, id: number): User => new User({ ...account, id, publicId: `usr-${id}` })
export const session = (fields: Partial<SessionStateFields> = {}): SessionState =>
  new SessionState({
    id: 5,
    userId: 9,
    role: "student",
    createdAt: new Date(0),
    lastSeenAt: new Date(0),
    secondFactorVerifiedAt: null,
    secondFactorConfirmed: false,
    ...fields,
  })

export function granted<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`refus inattendu : ${result.code} ${JSON.stringify(result.errors)}`)
  return result.value
}
export function refusal<T>(result: Result<T>): [Failure["code"], Failure["errors"]] {
  if (result.ok) throw new Error("un refus était attendu")
  return [result.code, result.errors]
}
export const codeOf = <T>(result: Result<T>): string => (result.ok ? "ok" : result.code)
export const errorKeys = <T>(result: Result<T>): string[] => Object.keys(refusal(result)[1])

export type Fake<Port> = Port & {
  /** Les arguments reçus par la méthode, dans l'ordre des appels. */
  received(method: keyof Port & string): unknown[]
  /** Les méthodes appelées, dans l'ordre. */
  readonly called: readonly string[]
}

/** Un port réduit aux méthodes que le cas attend, et qui garde ce qu'il reçoit ; toute autre méthode lève. */
export function fake<Port extends object>(methods: Partial<Port>): Fake<Port> {
  const calls: { method: string; input: unknown }[] = []
  const recorded = Object.entries(methods as Record<string, (input: unknown) => unknown>).map(([method, run]) => [
    method,
    (input: unknown) => {
      calls.push({ method, input })
      return run(input)
    },
  ])
  return {
    ...Object.fromEntries(recorded),
    received: (method: string) => calls.filter((call) => call.method === method).map((call) => call.input),
    get called() {
      return calls.map((call) => call.method)
    },
  } as Fake<Port>
}

/** Exécute le bloc et compte ses appels ; une exception rappelle undo, comme un ROLLBACK. */
export class FakeTransaction implements TransactionPort {
  calls = 0
  isOpen = false
  readonly #begin: () => () => void

  constructor(begin: () => () => void = () => () => {}) {
    this.#begin = begin
  }

  async call<T>(block: () => Promise<T>): Promise<T> {
    this.calls += 1
    this.isOpen = true
    const undo = this.#begin()
    try {
      return await block()
    } catch (error) {
      undo()
      throw error
    } finally {
      this.isOpen = false
    }
  }

  async attempt<T>(block: () => Promise<T>): Promise<Result<T>> {
    return { ok: true, value: await this.call(block) }
  }

  attemptWithCause<T>(block: () => Promise<T>): Promise<Result<T>> {
    return this.attempt(block)
  }
}

/** Toutes les écritures des faux dépôts dans un même journal, rendu à son état d'avant quand la transaction est annulée. */
export class Journal {
  lines: unknown[][] = []
  readonly transaction = new FakeTransaction(() => {
    const before = [...this.lines]
    return () => {
      this.lines = before
    }
  })

  write(...line: unknown[]): void {
    this.lines.push(line)
  }
  of(kind: string): unknown[][] {
    return this.lines.filter((line) => line[0] === kind)
  }
}

const requireAuditAction = (action: string): void => {
  if (!AuditAction.isValid(action)) throw new Error(`action d'audit inconnue : ${action}`)
}

export const fakeAudit = (journal?: Journal) =>
  fake<AuditLogPort>({
    record: async (entry) => {
      requireAuditAction(entry.action)
      journal?.write("audit", entry)
      return true
    },
  })

/** Ignore un doublon (name, dedupKey), comme le dépôt ; failNext : la prochaine écriture échoue (false, rien n'est gardé). */
export class FakeEventLog implements EventLogPort {
  readonly events: Event[] = []
  failNext = false

  async record({ event }: { event: Event }): Promise<boolean> {
    if (this.failNext) {
      this.failNext = false
      return false
    }
    const known = event.dedupKey !== null && this.named(event.name).some((it) => it.dedupKey === event.dedupKey)
    if (!known) this.events.push(event)
    return true
  }
  async recordMany({ events }: { events: readonly Event[] }): Promise<number> {
    const before = this.events.length
    for (const event of events) await this.record({ event })
    return this.events.length - before
  }
  named(name: string): Event[] {
    return this.events.filter((event) => event.name === name)
  }
}

export const fakeUsers = (accounts: readonly User[], methods: Partial<UserRepositoryPort> = {}) => {
  const byContact = (contact: string) => accounts.find((account) => account.contact === contact) ?? null
  return fake<UserRepositoryPort>({
    find: async ({ id }) => accounts.find((account) => account.id === id) ?? null,
    findByPublicId: async ({ publicId }) => accounts.find((account) => account.publicId === publicId) ?? null,
    findByContact: async ({ contact }) => byContact(contact),
    authenticate: async ({ contact, pin }) => (pin === RIGHT_PIN ? byContact(contact) : null),
    ...methods,
  })
}

/** Le jeton « token » (clé « key ») désigne la session donnée ; une session ouverte reçoit l'id 42. */
export const fakeSessions = (state: SessionState | null = null, journal?: Journal) =>
  fake<SessionRepositoryPort>({
    create: async (input) => {
      journal?.write("session", input)
      return 42
    },
    findByTokenDigest: async ({ tokenDigest }) => (tokenDigest === digest("token") ? state : null),
    touch: async () => true,
    markSecondFactorVerified: async () => true,
    destroy: async () => true,
    destroyAllFor: async () => 1,
    destroyAllExcept: async () => 1,
  })

/** Garde le nombre d'échecs, comme le dépôt : un essai s'écrit en échec avant d'être évalué. */
export const fakeAttempts = (count = 0) => {
  const rows = new Map<number, Omit<Attempt, "isAllowed"> & { succeeded: boolean }>()
  let [failures, lastId] = [count, 0]
  const attempts = fake<LoginAttemptRepositoryPort>({
    claim: async ({ isAllowed, ...attempt }) => {
      if (!isAllowed(failures)) return { attemptId: null, failures }
      rows.set(++lastId, { ...attempt, succeeded: false })
      return { attemptId: lastId, failures: failures++ }
    },
    confirm: async ({ attemptId, userId }) => {
      const row = rows.get(attemptId)
      if (!row) return false
      rows.set(attemptId, { ...row, userId, succeeded: true })
      failures = 0
      return true
    },
    release: async ({ attemptId }) => {
      if (rows.delete(attemptId)) failures--
      return true
    },
    clearFailures: async () => 1,
    destroyAllFor: async () => 1,
  })
  return Object.assign(attempts, { rows: () => [...rows.values()] })
}
type Attempt = Parameters<LoginAttemptRepositoryPort["claim"]>[0]
export const outcomes = (attempts: ReturnType<typeof fakeAttempts>): boolean[] => attempts.rows().map((row) => row.succeeded)
export const actions = (audit: Fake<AuditLogPort>): string[] =>
  (audit.received("record") as { action: string }[]).map((entry) => entry.action)

export const fakeDevices = (methods: Partial<KnownDeviceRepositoryPort> = {}) =>
  fake<KnownDeviceRepositoryPort>({ remember: async () => true, revokeAllFor: async () => 1, purgeExpired: async () => 2, ...methods })

export const PHOTO: StoredPhoto = { contentType: "image/webp", data: new TextEncoder().encode("RIFF") }
export const fakePhotos = (photos: ReadonlyMap<number, StoredPhoto> = new Map()) => {
  const stored = new Map(photos)
  return fake<ProfilePhotoStorePort>({
    attach: async ({ userId, data, contentType }) => stored.set(userId, { data, contentType }).has(userId),
    isAttached: async ({ userId }) => stored.has(userId),
    remove: async ({ userId }) => stored.delete(userId),
    read: async ({ userId }) => stored.get(userId) ?? null,
  })
}
/** Un fichier de test/fixtures/files/photos de Rails : les mêmes octets des deux côtés. */
export const photoFile = (name: string): PhotoFile => {
  const content = new Uint8Array(readFileSync(new URL(`../../../../../test/fixtures/files/photos/${name}`, import.meta.url)))
  return { size: content.length, read: () => content }
}

/** Les abonnements push d'un compte, un par session donnée. */
export const fakePush = (userId = 3, sessionIds: readonly (number | null)[] = []) => {
  let kept = sessionIds.map(
    (sessionId) => new PushSubscription({ userId, sessionId, endpoint: `https://push.test/${sessionId}`, p256dh: "p", auth: "a" }),
  )
  return fake<PushSubscriptionRepositoryPort>({
    forUser: async (input) => kept.filter((subscription) => subscription.userId === input.userId),
    reattachSession: async () => 1,
    deleteForUserExceptSession: async (input) => {
      kept = kept.filter((subscription) => subscription.userId !== input.userId || subscription.sessionId === input.sessionId)
      return kept.length
    },
    deleteForUser: async () => 1,
    deleteForSessions: async () => 1,
  })
}

/** Les listes de matières, par « enseignant/établissement » ; une clé détachée refuse l'écriture (false). */
export const fakeMaterials = (lists: Readonly<Record<string, readonly number[]>> = {}, detached: readonly string[] = []) => {
  const stored = new Map(Object.entries(lists))
  return fake<TeacherMaterialRepositoryPort>({
    materialIdsFor: async ({ teacherId, schoolId }) => [...(stored.get(`${teacherId}/${schoolId}`) ?? [])],
    replace: async ({ teacherId, schoolId, materialIds }) => {
      const key = `${teacherId}/${schoolId}`
      if (detached.includes(key)) return false
      // Les matières gardées conservent leur rang, les nouvelles suivent.
      const before = stored.get(key) ?? []
      stored.set(key, [...before.filter((id) => materialIds.includes(id)), ...materialIds.filter((id) => !before.includes(id))])
      return true
    },
  })
}

/** Les classes déclarées par enseignant, filtrées par établissement quand il est donné, comme le dépôt. */
export const fakeTeachings = (taught: Readonly<Record<number, readonly number[]>>, schoolOf: Readonly<Record<number, number>>) =>
  fake<TeachingRepositoryPort>({
    classroomIdsFor: async ({ teacherId, schoolId = null }) =>
      (taught[teacherId] ?? []).filter((classroomId) => schoolId === null || schoolOf[classroomId] === schoolId),
  })

/**
 * Comme l'index unique partiel : un numéro qui attend déjà une invitation (jusqu'à pendingUntil) est un conflit, tant que la
 * périmée n'est pas révoquée. created : les seules invitations vraiment écrites.
 */
export const fakeInvitations = (pendingUntil?: Date) => {
  let pending = pendingUntil
  const created: unknown[] = []
  const invitations = fake<InvitationRepositoryPort>({
    revokeExpired: async ({ at }) => {
      if (!pending || pending > at) return 0
      pending = undefined
      return 1
    },
    create: async (input) => {
      if (pending) return failure("conflict", { contact: ["already_invited"] })
      created.push(input)
      return success(new Invitation({ id: 31, ...input }))
    },
  })
  return { invitations, created }
}

const LINKS: Readonly<Record<string, InviteLink>> = {
  // Le collègue 7 enseigne au 31 (actif), 8 au 32 (désactivé), 9 n'a plus d'établissement.
  "0a1b2c3d4e5f": new InviteLink({ schoolId: 31, schoolActive: true, channel: "colleague", referrerId: 7 }),
  aaaaaaaaaaaa: new InviteLink({ schoolId: 32, schoolActive: false, channel: "colleague", referrerId: 8 }),
  bbbbbbbbbbbb: new InviteLink({ schoolId: null, schoolActive: false, channel: "colleague", referrerId: 9 }),
  dddddddddddd: new InviteLink({ schoolId: 31, schoolActive: true, channel: "direction", referrerId: null }),
  eeeeeeeeeeee: new InviteLink({ schoolId: 31, schoolActive: true, channel: "team", referrerId: null }),
  ffffffffffff: new InviteLink({ schoolId: 32, schoolActive: false, channel: "team", referrerId: null }),
}
const TEACHER_SCHOOLS = [
  new School({ id: 31, publicId: "sch-lmc", drenaId: 1, name: "Lycée Moderne de Cocody", status: "active" }),
  new School({ id: 32, publicId: "sch-closed", drenaId: 1, name: "Lycée fermé", status: "inactive" }),
  new School({ id: 33, publicId: "sch-draft", drenaId: 1, name: "Lycée en brouillon", status: "draft" }),
  new School({ id: 34, publicId: "sch-other", drenaId: 2, name: "Lycée d'Abidjan 2", status: "active" }),
]
const DRENAS = [
  new Drena({ id: 1, publicId: "drn-abj1", name: "Abidjan 1" }),
  new Drena({ id: 2, publicId: "drn-abj2", name: "Abidjan 2" }),
]
const SUBJECTS = [
  new Material({ id: 5, slug: "svt", name: "SVT", shortname: "SVT", category: "science" }),
  new Material({ id: 6, slug: "physique-chimie", name: "Physique-Chimie", shortname: "PC", category: "science" }),
]

/** L'inscription d'un enseignant : chaque écriture va au même journal, que la transaction annule. */
export type TeacherRegistration = {
  at: Date
  fields?: TeacherRegistrationFields
  by?: Actor | null
  origin?: { source: string; campaign: string | null; visitorId: string; seenAt: Date } | null
  refuses?: "contact" | "attachment" | "referral"
  eventLog?: FakeEventLog
}
export async function registerTeacher({ at, fields = {}, by = null, origin = null, refuses, eventLog }: TeacherRegistration) {
  const journal = new Journal()
  const registrations = fake<RegistrationRepositoryPort>({
    createTeacher: async ({ user, joinedVia }) => {
      if (refuses === "contact") return failure("conflict", { contact: ["taken"] })
      journal.write("user", user.contact, user.role, joinedVia)
      return success(saved(user, 41))
    },
  })
  const schools = fake<SchoolRepositoryPort>({
    findByPublicId: async ({ publicId }) => TEACHER_SCHOOLS.find((school) => school.publicId === publicId) ?? null,
    attachTeacher: async (input) => {
      if (refuses === "attachment") return failure("conflict")
      journal.write("school", input)
      return success()
    },
  })
  const inviteLinks = fake<InviteLinkRepositoryPort>({ resolve: async ({ token }) => LINKS[token] ?? null })
  const users = fakeUsers([], { recordOrigin: async () => true })
  const useCase = new RegisterTeacher({
    registrations,
    schools,
    drenas: fake<DrenaRepositoryPort>({
      findByPublicId: async ({ publicId }) => DRENAS.find((drena) => drena.publicId === publicId) ?? null,
    }),
    inviteLinks,
    taxonomy: fake<TaxonomyRepositoryPort>({
      findMaterial: async ({ slug }) => SUBJECTS.find((material) => material.slug === slug) ?? null,
    }),
    sessions: fakeSessions(null, journal),
    referrals: fake<ReferralRepositoryPort>({
      recordReferral: async (input) => {
        if (refuses === "referral") return failure("conflict")
        journal.write("referral", input)
        return success()
      },
    }),
    auditLog: fakeAudit(journal),
    policy: new RegisterTeacherPolicy(),
    transaction: journal.transaction,
    digestKey: "k".repeat(32),
    clock: fixedClock(at),
    teacherMaterials: fake<TeacherMaterialRepositoryPort>({
      replace: async (input) => {
        journal.write("materials", input)
        return true
      },
    }),
    ...(eventLog && { eventLog, users }),
  })
  const dto = new TeacherRegistrationInput({
    lastName: "KOUASSI",
    firstName: "Aya Marie",
    gender: "female",
    contact: "05 01 02 03 04",
    pin: "4821",
    drenaPublicId: "drn-abj1",
    schoolPublicId: "sch-lmc",
    materialSlug: "svt",
    ...fields,
  })
  const result = await useCase.call({ actor: by, dto, ip: "1.2.3.4", userAgent: "Chrome", origin })
  return { result, journal, registrations, inviteLinks, users }
}
