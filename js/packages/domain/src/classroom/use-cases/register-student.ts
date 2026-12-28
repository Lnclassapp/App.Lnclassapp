import { Event } from "../../analytics/entities/event.ts"
import { Origin } from "../../analytics/entities/origin.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { SecretDigest } from "../../identity/entities/secret-digest.ts"
import { User } from "../../identity/entities/user.ts"
import type { RegistrationRepositoryPort } from "../../identity/ports/registration-repository-port.ts"
import type { SessionRepositoryPort } from "../../identity/ports/session-repository-port.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { StudentRegistrationInput } from "../dtos/student-registration-input.ts"
import type { Classroom } from "../entities/classroom.ts"
import { SignupSource } from "../entities/signup-source.ts"
import type { JoinPolicy } from "../policies/join-policy.ts"
import type { InviteCodeRepositoryPort } from "../ports/invite-code-repository-port.ts"
import type { MembershipRepositoryPort } from "../ports/membership-repository-port.ts"
import type { SignupAttributionRepositoryPort } from "../ports/signup-attribution-repository-port.ts"
import { ClassroomDesignation, type ClassroomDesignationDependencies, type ClassroomDestination } from "./classroom-designation.ts"
import { Refused, refusable } from "./support.ts"

/** token : le jeton de la session ouverte, pour le cookie. */
export type RegisteredStudent = { readonly user: User; readonly classroom: Classroom; readonly token: string }

type Dependencies = ClassroomDesignationDependencies & {
  registrations: RegistrationRepositoryPort
  memberships: MembershipRepositoryPort
  sessions: SessionRepositoryPort
  policy: JoinPolicy
  transaction: TransactionPort
  digestKey: string | Uint8Array
  attributions: SignupAttributionRepositoryPort
  inviteCodes: InviteCodeRepositoryPort
  eventLog?: EventLogPort | null
  users?: Pick<UserRepositoryPort, "recordOrigin"> | null
}

/** origin : celle du cookie (premier contact), null → « direct ». */
type Request = { ip: string | null; userAgent: string | null; origin?: Parameters<typeof Origin.resolve>[0] }
type Input = Request & { actor: Actor | null; dto: StudentRegistrationInput }

/** Un visiteur crée son compte d'élève et entre aussitôt dans sa classe, dans une seule transaction (ADR-0085). */
export class RegisterStudent {
  static readonly ROLE = "student"
  static readonly ALREADY_ENROLLED = { base: ["already_enrolled"] }

  readonly #deps: Dependencies
  readonly #designation: ClassroomDesignation

  constructor(deps: Dependencies) {
    this.#deps = deps
    this.#designation = new ClassroomDesignation(deps)
  }

  /**
   * Refus : invalid (formulaire, code inconnu, classe hors liste), forbidden (déjà connecté, ou raison en base), conflict (numéro pris,
   * écriture refusée).
   */
  async call({ actor, dto, ...request }: Input): Promise<Result<RegisteredStudent>> {
    // Inscription publique : un élève connecté change de classe ailleurs (JoinAsStudent), les autres rôles n'ont rien ici.
    if (actor !== null) return failure("forbidden", actor.isStudent ? RegisterStudent.ALREADY_ENROLLED : {})
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    return refusable(() => this.#deps.transaction.call(() => this.#register(dto, request)))
  }

  /**
   * Le verrou de la classe sérialise les adhésions : l'effectif lu reste juste jusqu'au commit (ADR-0041). Résolu de nouveau à l'envoi, un
   * lien valide l'emporte sur le code et sur la classe envoyés ; mort, il retombe sans rien dire sur le code, puis sur la voie standard.
   * Un code l'emporte sur la classe envoyée et ne retombe pas sur elle : inconnu, il est refusé (ADR code §4.6).
   */
  async #register(dto: StudentRegistrationInput, request: Request): Promise<Result<RegisteredStudent>> {
    const linked = await this.#designation.linked(dto.linkToken)
    const designated = linked === null ? await this.#designation.codedOrChosen(dto) : success(linked)
    if (!designated.ok) return designated
    const destination = designated.value

    // Un compte qui vient de naître n'a jamais été retiré d'une classe.
    const viaLink = destination.via === ClassroomDesignation.LINK
    const allowed = this.#deps.policy.call({ actor: null, classroom: destination.classroom, viaLink, removed: false })
    if (!allowed.ok) return allowed

    const { lastName, firstName, contact, gender } = dto
    const user = new User({ lastName, firstName, contact, gender, role: RegisterStudent.ROLE })
    const created = await this.#deps.registrations.createStudent({ user, pin: dto.pin ?? "" })
    if (!created.ok) return created
    return this.#enroll(created.value, dto, destination, request)
  }

  /** Un refus après la création du compte annule tout. */
  async #enroll(
    user: User,
    dto: StudentRegistrationInput,
    destination: ClassroomDestination,
    { ip, userAgent, origin = null }: Request,
  ): Promise<Result<RegisteredStudent>> {
    const { memberships, attributions, clock } = this.#deps
    const { classroom, via } = destination
    const now = clock.now()
    const added = await memberships.addPrimary({ classroomId: classroom.id, studentId: user.id, via, at: now })
    if (!added.ok) throw new Refused(added)

    const inviterId = await this.#inviterOf(dto, destination)
    const source = SignupSource.resolve({ via, qr: dto.arrivalSource === SignupSource.QR_TAG, inviterId })
    const attributed = await attributions.record({ studentId: user.id, classroomId: classroom.id, source, inviterId, at: now })
    if (!attributed.ok) throw new Refused(attributed)

    await this.#journal(user, destination, inviterId, Origin.resolve(origin), now)
    return success({ user, classroom, token: await this.#openSession(user, ip, userAgent, now) })
  }

  /** L'invitant n'est cherché que sur la voie du lien ; un code inconnu ou d'un élève anonymisé ne désigne personne. */
  async #inviterOf(dto: StudentRegistrationInput, { via }: ClassroomDestination): Promise<number | null> {
    if (via !== ClassroomDesignation.LINK || dto.inviteCode === null) return null
    return this.#deps.inviteCodes.inviterFor({ code: dto.inviteCode })
  }

  /** L'origine est copiée sur le compte, une fois. Le journal ne fait jamais échouer l'inscription : il rend false, rien n'est levé. */
  async #journal(user: User, { classroom, via }: ClassroomDestination, inviterId: number | null, origin: Origin, now: Date): Promise<void> {
    const { source, campaign, visitorId, seenAt } = origin
    await this.#deps.users?.recordOrigin({ userId: user.id, source, campaign, visitorId, seenAt })
    const { eventLog } = this.#deps
    if (!eventLog) return

    const base = { userId: user.id, visitorId, role: RegisterStudent.ROLE, schoolId: classroom.schoolId, occurredAt: now } as const
    await eventLog.record({
      event: new Event({
        ...base,
        name: "signup_completed",
        classroomId: classroom.id,
        dedupKey: `user:${user.id}`,
        properties: { source, campaign, flow: via },
      }),
    })
    await eventLog.record({
      event: new Event({
        ...base,
        name: "classroom_joined",
        classroomId: classroom.id,
        dedupKey: `join:${user.id}:${classroom.id}`,
        properties: { source: via },
      }),
    })
    if (inviterId === null) return
    await eventLog.record({
      event: new Event({
        ...base,
        name: "referral_signup",
        dedupKey: `referral:${user.id}`,
        properties: { source, inviter_role: RegisterStudent.ROLE },
      }),
    })
  }

  async #openSession(user: User, ip: string | null, userAgent: string | null, now: Date): Promise<string> {
    const token = SecretDigest.generateToken()
    const tokenDigest = SecretDigest.hmac(token, { key: this.#deps.digestKey })
    await this.#deps.sessions.create({ userId: user.id, tokenDigest, ip, userAgent, at: now })
    return token
  }
}
