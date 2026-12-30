import type { School } from "../../school/entities/school.ts"
import { Staff } from "../../school/entities/staff.ts"
import type { SchoolRepositoryPort } from "../../school/ports/school-repository-port.ts"
import type { StaffRepositoryPort } from "../../school/ports/staff-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { SchoolStaffRegistrationInput } from "../dtos/school-staff-registration-input.ts"
import type { Actor } from "../entities/actor.ts"
import { User } from "../entities/user.ts"
import type { RegisterSchoolStaffPolicy } from "../policies/register-school-staff-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { RegistrationRepositoryPort } from "../ports/registration-repository-port.ts"
import type { SessionRepositoryPort } from "../ports/session-repository-port.ts"
import { Aborted, abortable, written } from "./aborted.ts"
import type { Authenticated } from "./authenticate.ts"
import { openSession, type SessionOrigin } from "./open-session.ts"
import { present } from "./present.ts"

type Dependencies = {
  registrations: RegistrationRepositoryPort
  schools: SchoolRepositoryPort
  staffs: StaffRepositoryPort
  sessions: SessionRepositoryPort
  auditLog: AuditLogPort
  policy: RegisterSchoolStaffPolicy
  transaction: TransactionPort
  digestKey: string | Uint8Array
  clock: Clock
}

/** Une direction s'inscrit avec le code de son établissement, sa fonction choisie ; la session est ouverte (ADR-0077, 0092). */
export class RegisterSchoolStaff {
  static readonly ROLE = "school_admin"
  static readonly JOINED_VIA = "code"
  static readonly INVALID_CODE = { school_code: ["inclusion"] }
  static readonly CAP_REACHED = { base: ["cap_reached"] }
  static readonly HEAD_TAKEN = { position: ["head_taken"] }

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * → forbidden (déjà connecté) | invalid | conflict (numéro pris, plafond atteint, ou chef d'établissement déjà actif
   * { position: ["head_taken"] }, sans nommer le chef)
   */
  async call({
    actor,
    dto,
    ip,
    userAgent,
  }: { actor: Actor | null; dto: SchoolStaffRegistrationInput } & SessionOrigin): Promise<Result<Authenticated>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    // Code inconnu, remplacé, ou d'un établissement inactif ou en brouillon : la même erreur, rien n'est révélé.
    const school = await this.#deps.schools.findBySchoolCode({ schoolCode: dto.schoolCode })
    if (!school?.isActive) return failure("invalid", RegisterSchoolStaff.INVALID_CODE)

    const now = this.#deps.clock.now()
    return abortable(() => this.#deps.transaction.call(() => this.#register(dto, school, { ip, userAgent }, now)))
  }

  /** Le plafond et le chef unique sont vérifiés sous le verrou de l'établissement (ADR-0077 §6, 0092 §4.3) : refusés, ils annulent le compte. */
  async #register(dto: SchoolStaffRegistrationInput, school: School, origin: SessionOrigin, now: Date): Promise<Result<Authenticated>> {
    const { registrations, auditLog } = this.#deps
    const { ROLE, JOINED_VIA } = RegisterSchoolStaff
    const { lastName, firstName, contact, gender } = dto
    const position = present(dto.position)
    const account = new User({ lastName, firstName, contact, gender, role: ROLE })
    const user = written(await registrations.createSchoolAdmin({ user: account, pin: present(dto.pin) }))
    await this.#attach(user, school, position, now)
    const { token } = await openSession(this.#deps, { userId: user.id, origin, now })
    await auditLog.record({
      action: "school_staff.registered",
      actorId: user.id,
      at: now,
      subjectType: "User",
      subjectId: user.id,
      metadata: { school_id: school.id, joined_via: JOINED_VIA, position },
      ip: origin.ip,
    })
    return success({ user, token })
  }

  async #attach(user: User, school: School, position: string, now: Date): Promise<void> {
    const { CAP_REACHED, HEAD_TAKEN } = RegisterSchoolStaff
    const outcome = await this.#deps.staffs.attachByCode({ userId: user.id, schoolId: school.id, cap: Staff.CODE_CAP, position, at: now })
    if (outcome === "cap_reached") throw new Aborted(failure("conflict", CAP_REACHED))
    if (outcome === "head_taken") throw new Aborted(failure("conflict", HEAD_TAKEN))
    if (outcome !== "attached") throw new Error(`unexpected outcome from attachByCode: ${outcome}`)
  }
}
