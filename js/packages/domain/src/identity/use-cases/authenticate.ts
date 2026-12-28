import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { CredentialsInput } from "../dtos/credentials-input.ts"
import { Lockout } from "../entities/lockout.ts"
import type { User } from "../entities/user.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { LoginAttemptRepositoryPort } from "../ports/login-attempt-repository-port.ts"
import type { SessionRepositoryPort } from "../ports/session-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { eventRole } from "./event-role.ts"
import { openSession } from "./open-session.ts"
import { present } from "./present.ts"

export type AuthenticateDependencies = {
  users: UserRepositoryPort
  loginAttempts: LoginAttemptRepositoryPort
  sessions: SessionRepositoryPort
  auditLog: AuditLogPort
  digestKey: string | Uint8Array
  clock: Clock
  eventLog?: EventLogPort | null
}

export type Authenticated = { readonly user: User; readonly token: string }

/**
 * Connexion par contact et PIN, verrouillage progressif, aiguillage des coques Android, ouverture d'une session serveur.
 * Pas de policy : l'acteur n'existe pas encore (ADR-0028).
 */
export class Authenticate {
  static readonly KIND = "pin"
  /** Un numéro inconnu et un PIN faux reçoivent le même message. */
  static readonly INVALID = { base: ["invalid_credentials"] }
  /** ADR-0086 §4.5 : un compte entré dans la coque d'un autre rôle ; `app` porte l'app à proposer. */
  static readonly WRONG_APP = "wrong_app"
  static readonly WRONG_APP_FOR: Readonly<Record<string, string>> = { student: "android_student", teacher: "android_teacher" }
  /** La direction et l'équipe n'ont pas d'app : elles continuent sur le site. */
  static readonly WRONG_APP_DEFAULT = "web"

  readonly #deps: AuthenticateDependencies

  constructor(deps: AuthenticateDependencies) {
    this.#deps = deps
  }

  /** → invalid | locked { retry_after } | conflict { base: ["wrong_app"], app: [app proposée] }, sans session */
  async call({ dto }: { dto: CredentialsInput }): Promise<Result<Authenticated>> {
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    const now = this.#deps.clock.now()
    const failures = await this.#deps.loginAttempts.consecutiveFailures({ contact: dto.attemptKey, kind: Authenticate.KIND })
    const retryAfter = Lockout.retryAfter({ failures: failures.count, lastFailedAt: failures.lastFailedAt, now })
    if (retryAfter) return failure("locked", { retry_after: [retryAfter] })

    const user = await this.#deps.users.authenticate({ contact: present(dto.contact), pin: present(dto.pin) })
    if (!user) return this.#reject(dto, failures.count + 1, now)

    // Le PIN était juste : la tentative compte comme réussie, même refusée par la coque.
    await this.#record(dto, user.id, now)
    if (!dto.admits(user.role)) return this.#wrongApp(user)

    const { token } = await openSession(this.#deps, { userId: user.id, origin: dto, now })
    await this.#logLogin(user, now)
    return success({ user, token })
  }

  async #reject(dto: CredentialsInput, failures: number, now: Date): Promise<Result<Authenticated>> {
    await this.#record(dto, null, now)
    if (Lockout.isTierReached(failures)) {
      const subject = await this.#deps.users.findByContact({ contact: present(dto.contact) })
      await this.#deps.auditLog.record({
        action: "login.locked",
        actorId: null,
        subjectType: "User",
        subjectId: subject?.id ?? null,
        metadata: { kind: Authenticate.KIND, failures },
        ip: dto.ip,
        at: now,
      })
    }
    return failure("invalid", Authenticate.INVALID)
  }

  #wrongApp(user: User): Result<Authenticated> {
    const app = Authenticate.WRONG_APP_FOR[user.role] ?? Authenticate.WRONG_APP_DEFAULT
    return failure("conflict", { base: [Authenticate.WRONG_APP], app: [app] })
  }

  /** userId null : la tentative a échoué. */
  async #record(dto: CredentialsInput, userId: number | null, now: Date): Promise<void> {
    const succeeded = userId !== null
    await this.#deps.loginAttempts.record({ contact: dto.attemptKey, userId, ip: dto.ip, succeeded, kind: Authenticate.KIND, at: now })
  }

  /** Se connecter n'est pas apprendre : jamais d'active_day ici. Le journal ne fait jamais échouer la connexion (il rend false). */
  async #logLogin(user: User, now: Date): Promise<void> {
    await this.#deps.eventLog?.record({
      event: new Event({
        name: "login_succeeded",
        userId: user.id,
        role: eventRole(user),
        occurredAt: now,
        properties: { kind: Authenticate.KIND },
      }),
    })
  }
}
