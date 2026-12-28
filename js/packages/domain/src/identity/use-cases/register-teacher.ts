import { Event } from "../../analytics/entities/event.ts"
import { Origin } from "../../analytics/entities/origin.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { TaxonomyRepositoryPort } from "../../catalog/ports/taxonomy-repository-port.ts"
import type { DrenaRepositoryPort } from "../../school/ports/drena-repository-port.ts"
import type { SchoolRepositoryPort } from "../../school/ports/school-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { TeacherRegistrationInput } from "../dtos/teacher-registration-input.ts"
import type { Actor } from "../entities/actor.ts"
import { TeacherMaterials } from "../entities/teacher-materials.ts"
import { User } from "../entities/user.ts"
import type { RegisterTeacherPolicy } from "../policies/register-teacher-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { InviteLink, InviteLinkChannel, InviteLinkRepositoryPort } from "../ports/invite-link-repository-port.ts"
import type { ReferralRepositoryPort, ReferralSource } from "../ports/referral-repository-port.ts"
import type { RegistrationRepositoryPort } from "../ports/registration-repository-port.ts"
import type { SessionRepositoryPort } from "../ports/session-repository-port.ts"
import type { TeacherMaterialRepositoryPort } from "../ports/teacher-material-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { abortable, written } from "./aborted.ts"
import type { Authenticated } from "./authenticate.ts"
import { openSession, type SessionOrigin } from "./open-session.ts"
import { present } from "./present.ts"

type Dependencies = {
  registrations: RegistrationRepositoryPort
  schools: SchoolRepositoryPort
  drenas: DrenaRepositoryPort
  inviteLinks: InviteLinkRepositoryPort
  taxonomy: TaxonomyRepositoryPort
  sessions: SessionRepositoryPort
  referrals: ReferralRepositoryPort
  auditLog: AuditLogPort
  policy: RegisterTeacherPolicy
  transaction: TransactionPort
  digestKey: string | Uint8Array
  clock: Clock
  /** Ses matières dans l'établissement (ADR-0103). */
  teacherMaterials: TeacherMaterialRepositoryPort
  eventLog?: EventLogPort | null
  users?: UserRepositoryPort | null
}
type RawOrigin = Parameters<typeof Origin.resolve>[0]

/**
 * L'établissement désigné et la voie qui y mène ; referrerId : le collègue du lien, sinon null ; source : celle du parrainage
 * (« link » : le lien d'un établissement ; « sponsor » : le lien de parrainage, ADR-0094 §11).
 */
type Destination = {
  readonly schoolId: number
  readonly channel: "standard" | InviteLinkChannel
  readonly referrerId: number | null
  readonly source: ReferralSource
}

/** Un enseignant s'inscrit, rattaché à un établissement choisi ou à celui du lien reçu ; la session est ouverte (ADR-0063, 0083). */
export class RegisterTeacher {
  static readonly ROLE = "teacher"
  static readonly STANDARD = "standard"
  static readonly COLLEAGUE = "colleague"

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * origin : le cookie d'origine (premier contact), null → « direct ».
   * → forbidden (déjà connecté) | invalid (formulaire, matière, établissement) | conflict
   */
  async call({
    actor,
    dto,
    ip,
    userAgent,
    origin = null,
  }: { actor: Actor | null; dto: TeacherRegistrationInput; origin?: RawOrigin } & SessionOrigin): Promise<Result<Authenticated>> {
    const { policy, taxonomy, transaction, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    // L'établissement n'est jugé qu'une fois tout le reste valide : le formulaire ne sert pas d'oracle.
    const material = await taxonomy.findMaterial({ slug: present(dto.materialSlug) })
    if (!material) return failure("invalid", { material_slug: ["inclusion"] })

    // ADR-0103 §4.4, amendé : une seule matière à l'inscription ; les suivantes viennent du profil.
    const materialIds = TeacherMaterials.build([material.id])
    if (!materialIds.ok) return materialIds

    const link = await this.#inviteLink(dto.inviteToken)
    const destination = link && !link.sponsor ? success(invited(link)) : await this.#chosen(dto, link)
    if (!destination.ok) return destination

    const now = clock.now()
    return abortable(() =>
      transaction.call(() => this.#register(dto, destination.value, materialIds.value, { ip, userAgent }, Origin.resolve(origin), now)),
    )
  }

  /** Résolu de nouveau à l'envoi (ADR-0083 §4.1). Un lien devenu invalide retombe, sans rien dire, sur la voie standard. */
  async #inviteLink(token: string | null): Promise<InviteLink | null> {
    const link = token === null ? null : await this.#deps.inviteLinks.resolve({ token })
    return link?.isValid ? link : null
  }

  /**
   * Inconnu, inactif, en brouillon ou d'une autre DRENA : la même erreur sur l'établissement. sponsor : le lien de parrainage d'un
   * collègue (ADR-0094 §11), qui laisse choisir l'établissement et note le parrain.
   */
  async #chosen({ drenaPublicId, schoolPublicId }: TeacherRegistrationInput, sponsor: InviteLink | null): Promise<Result<Destination>> {
    if (!drenaPublicId || !schoolPublicId) {
      const drenaMissing = drenaPublicId ? {} : { drena_public_id: ["blank"] }
      const schoolMissing = schoolPublicId ? {} : { school_public_id: ["blank"] }
      return failure("invalid", { ...drenaMissing, ...schoolMissing })
    }

    const drena = await this.#deps.drenas.findByPublicId({ publicId: drenaPublicId })
    if (!drena) return failure("invalid", { drena_public_id: ["inclusion"] })

    const school = await this.#deps.schools.findByPublicId({ publicId: schoolPublicId })
    if (!school?.isActive || school.drenaId !== drena.id) return failure("invalid", { school_public_id: ["inclusion"] })

    const channel = sponsor ? RegisterTeacher.COLLEAGUE : RegisterTeacher.STANDARD
    return success({ schoolId: school.id, channel, referrerId: sponsor?.referrerId ?? null, source: "sponsor" })
  }

  async #register(
    dto: TeacherRegistrationInput,
    destination: Destination,
    materialIds: readonly number[],
    sessionOrigin: SessionOrigin,
    origin: ReturnType<typeof Origin.resolve>,
    now: Date,
  ): Promise<Result<Authenticated>> {
    const { registrations, schools, teacherMaterials, auditLog } = this.#deps
    const { schoolId, channel } = destination
    const { lastName, firstName, contact, gender } = dto
    const account = new User({ lastName, firstName, contact, gender, role: RegisterTeacher.ROLE })
    const user = written(await registrations.createTeacher({ user: account, pin: present(dto.pin), joinedVia: channel }))
    written(await schools.attachTeacher({ teacherId: user.id, schoolId, primary: true, at: now }))
    await teacherMaterials.replace({ teacherId: user.id, schoolId, materialIds, at: now })
    await this.#recordReferral(destination, user, now)
    await this.#journal(user, destination, origin, now)
    // ADR-0083 §4.4 bis (IE-23) : comme le rattachement depuis l'écran d'attente, avec la voie en plus.
    await auditLog.record({
      action: "school.changed",
      actorId: user.id,
      at: now,
      subjectType: "School",
      subjectId: schoolId,
      metadata: { change: "teacher_joined", via: channel },
      ip: sessionOrigin.ip,
    })
    const { token } = await openSession(this.#deps, { userId: user.id, origin: sessionOrigin, now })
    return success({ user, token })
  }

  /** Le parrainage (ADR-0063) ne vaut que pour le lien d'un collègue. Un refus de la base (filleul déjà parrainé) n'annule pas l'inscription. */
  async #recordReferral({ channel, referrerId, schoolId, source }: Destination, user: User, now: Date): Promise<void> {
    if (channel !== RegisterTeacher.COLLEAGUE) return

    await this.#deps.referrals.recordReferral({ referrerId, refereeId: user.id, schoolId, source, at: now })
  }

  /** L'origine est copiée sur le compte, une fois. Le journal ne fait jamais échouer l'inscription (il rend false, rien n'est levé). */
  async #journal(user: User, { channel, schoolId }: Destination, origin: ReturnType<typeof Origin.resolve>, now: Date): Promise<void> {
    const { users, eventLog } = this.#deps
    const { source, campaign, visitorId, seenAt } = origin
    await users?.recordOrigin({ userId: user.id, source, campaign, visitorId, seenAt })
    if (!eventLog) return

    const base = { userId: user.id, visitorId, role: RegisterTeacher.ROLE, schoolId, occurredAt: now } as const
    const properties = { source, campaign, flow: channel }
    await eventLog.record({ event: new Event({ ...base, name: "signup_completed", dedupKey: `user:${user.id}`, properties }) })
    if (channel !== RegisterTeacher.COLLEAGUE) return

    const referral = { source, inviter_role: RegisterTeacher.ROLE }
    await eventLog.record({
      event: new Event({ ...base, name: "referral_signup", dedupKey: `referral:${user.id}`, properties: referral }),
    })
  }
}

/** Le lien d'un établissement l'emporte sur l'établissement envoyé. */
const invited = ({ schoolId, channel, referrerId }: InviteLink): Destination => ({
  schoolId: present(schoolId),
  channel,
  referrerId,
  source: "link",
})
