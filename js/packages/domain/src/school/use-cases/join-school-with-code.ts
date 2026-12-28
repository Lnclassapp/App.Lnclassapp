import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { InviteLinkRepositoryPort } from "../../identity/ports/invite-link-repository-port.ts"
import type { SessionRepositoryPort } from "../../identity/ports/session-repository-port.ts"
import type { TeacherMaterialRepositoryPort } from "../../identity/ports/teacher-material-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import { SchoolInviteJoinInput } from "../dtos/school-invite-join-input.ts"
import type { SchoolJoinInput } from "../dtos/school-join-input.ts"
import type { School } from "../entities/school.ts"
import { TeacherSchools } from "../entities/teacher-schools.ts"
import type { JoinSchoolWithCodePolicy } from "../policies/join-school-with-code-policy.ts"
import type { DrenaRepositoryPort } from "../ports/drena-repository-port.ts"
import type { JoinRequestRepositoryPort } from "../ports/join-request-repository-port.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"
import type { TeacherDepartureRepositoryPort } from "../ports/teacher-departure-repository-port.ts"
import { Aborted, rescueAborted } from "./support.ts"

const STANDARD = "standard"
/**
 * Le lien d'un établissement ou d'un collègue ne vaut que par l'établissement qu'il désigne ; le parrainage sans établissement
 * ne rattache à rien (ADR-0094 §11).
 */
const INVALID_LINK = failure("invalid", { base: ["invite_invalid"] })

type Destination = { readonly school: School; readonly via: string }

type Dependencies = {
  schools: SchoolRepositoryPort
  drenas: DrenaRepositoryPort
  departures: TeacherDepartureRepositoryPort
  /** Seule une demande en attente va à la policy (ADR-0071 §4.5). */
  joinRequests: JoinRequestRepositoryPort
  inviteLinks: InviteLinkRepositoryPort
  sessions: SessionRepositoryPort
  auditLog: AuditLogPort
  policy: JoinSchoolWithCodePolicy
  transaction: TransactionPort
  clock: Clock
  /** L'établissement ajouté reçoit les matières de l'établissement courant (ADR-0103 §4.4). */
  teacherMaterials: TeacherMaterialRepositoryPort
  /** Facultatif : school_joined. */
  eventLog?: EventLogPort | null
}

/** Un enseignant rejoint un établissement, choisi dans sa DRENA ou par un lien /i/<jeton> ; le nom reste celui de l'ancienne voie par code. */
export class JoinSchoolWithCode {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * sessionId : la session de la requête, jamais un paramètre ; elle passe sur un établissement ajouté. Refus : forbidden
   * (policy ; plafond : base schools_limit), invalid (choix : neutre ; lien : base invite_invalid), conflict (base
   * already_attached | schools_limit, sous verrou).
   */
  call(input: { actor: Actor | null; dto: SchoolJoinInput | SchoolInviteJoinInput; sessionId?: number | null }): Promise<Result<School>> {
    const { schools, joinRequests, policy, transaction, clock } = this.#deps
    const { actor, dto, sessionId = null } = input
    return rescueAborted(async () => {
      if (!actor?.isTeacher) return failure("forbidden")

      const teacherId = actor.userId
      const schoolsCount = (await schools.schoolIdsFor({ teacherId })).length
      const allowed = policy.call({ actor, pendingRequest: await joinRequests.pendingFor({ teacherId }), schoolsCount })
      if (!allowed.ok) return allowed
      if (!dto.errors.empty) return failure("invalid", dto.errors.toRecord())

      const destination = await (dto instanceof SchoolInviteJoinInput ? this.#invited(actor, dto) : this.#chosen(actor, dto))
      if (!destination.ok) return destination

      return transaction.call(() => this.#join(actor, destination.value, sessionId, clock.now()))
    })
  }

  /** Inconnu, inactif ou en brouillon, d'une autre DRENA, ou qui l'a retiré : la même erreur, rien n'est révélé. */
  async #chosen(actor: Actor, dto: SchoolJoinInput): Promise<Result<Destination>> {
    const school = dto.schoolPublicId === null ? null : await this.#deps.schools.findByPublicId({ publicId: dto.schoolPublicId })
    if (await this.#isJoinable(actor, school)) {
      const drena = dto.drenaPublicId === null ? null : await this.#deps.drenas.findByPublicId({ publicId: dto.drenaPublicId })
      if (school !== null && drena?.id === school.drenaId) return success({ school, via: STANDARD })
    }
    return failure("invalid", { school_public_id: ["inclusion"] })
  }

  /**
   * Résolu de nouveau à l'envoi (ADR-0083 §4.1) : inconnu, établissement inactif, collègue anonymisé, parrainage sans
   * établissement ou établissement qui l'a retiré : « Ce lien n'est plus valable », sans dire pourquoi.
   */
  async #invited(actor: Actor, { token }: SchoolInviteJoinInput): Promise<Result<Destination>> {
    const link = token === null ? null : await this.#deps.inviteLinks.resolve({ token })
    if (!link?.isValid || link.schoolId === null) return INVALID_LINK

    const school = await this.#deps.schools.findById({ id: link.schoolId })
    return school !== null && (await this.#isJoinable(actor, school)) ? success({ school, via: link.channel }) : INVALID_LINK
  }

  async #isJoinable(actor: Actor, school: School | null): Promise<boolean> {
    if (!school?.isActive) return false
    return (await this.#deps.departures.openFor({ teacherId: actor.userId, schoolId: school.id })) === null
  }

  /**
   * Sous le verrou du compte (attachTeacherWithinCap) : déjà rattaché ou plafond atteint par un autre onglet. Le principal est
   * décidé sous ce verrou et rendu : un autre onglet a pu rattacher un établissement depuis la lecture.
   */
  async #join(actor: Actor, { school, via }: Destination, sessionId: number | null, at: Date): Promise<Result<School>> {
    const { schools, teacherMaterials, auditLog, sessions } = this.#deps
    const teacherId = actor.userId
    const schoolId = school.id
    const attached = await schools.attachTeacherWithinCap({ teacherId, schoolId, cap: TeacherSchools.MAX, at })
    if (!attached.ok) throw new Aborted(attached)

    await teacherMaterials.inherit({ teacherId, schoolId, fromSchoolId: actor.schoolId, at })
    await auditLog.record({
      action: "school.changed",
      actorId: teacherId,
      at,
      subjectType: "School",
      subjectId: schoolId,
      metadata: { change: "teacher_joined", via },
    })
    if (sessionId !== null && !attached.value) await sessions.setCurrentSchool({ id: sessionId, schoolId })
    await this.#logJoined(teacherId, schoolId, via, at)
    return success(school)
  }

  /** Voie « link » pour un lien, « code » pour le choix dans la DRENA. Le journal ne fait jamais échouer le rattachement. */
  async #logJoined(userId: number, schoolId: number, via: string, at: Date): Promise<void> {
    await this.#deps.eventLog?.record({
      event: new Event({
        name: "school_joined",
        userId,
        role: "teacher",
        schoolId,
        occurredAt: at,
        dedupKey: `school:${userId}:${schoolId}`,
        properties: { via: via === STANDARD ? "code" : "link" },
      }),
    })
  }
}
