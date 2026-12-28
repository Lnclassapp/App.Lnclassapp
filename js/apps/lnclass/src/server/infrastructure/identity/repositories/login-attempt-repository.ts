import { db } from "@lnclass/db"
import {
  LOGIN_ATTEMPT_KINDS,
  type LoginAttemptKind,
  type LoginAttemptRepositoryPort,
  type LoginFailures,
} from "@lnclass/domain/identity/ports/login-attempt-repository-port"
import { boundedPresence, firstCharacters } from "./bounded-text.ts"

/** Un numéro non normalisé est gardé brut, coupé à la taille de la colonne. */
const stored = (contact: string): string => firstCharacters(contact, 20)

export class LoginAttemptRepository implements LoginAttemptRepositoryPort {
  async record(input: {
    contact: string
    userId: number | null
    ip: string | null
    succeeded: boolean
    kind: LoginAttemptKind
    at: Date
  }): Promise<boolean> {
    const { contact, userId, ip, succeeded, kind, at } = input
    if (!LOGIN_ATTEMPT_KINDS.includes(kind)) throw new RangeError(`type de tentative inconnu : ${kind}`)
    await db()
      .insertInto("login_attempts")
      .values({ contact: stored(contact), user_id: userId, succeeded, kind, ip_address: boundedPresence(ip, 45), created_at: at })
      .execute()
    return true
  }

  /** Le dernier succès se compare en base : lu en JavaScript, il perdrait ses microsecondes. */
  async consecutiveFailures({ contact, kind }: { contact: string; kind: LoginAttemptKind }): Promise<LoginFailures> {
    const attempts = db().selectFrom("login_attempts").where("contact", "=", stored(contact)).where("kind", "=", kind)
    const lastSuccess = attempts.where("succeeded", "=", true).select((eb) => eb.fn.max("created_at").as("at"))
    return attempts
      .where("succeeded", "=", false)
      .where((eb) => eb.or([eb(lastSuccess, "is", null), eb("created_at", ">", lastSuccess)]))
      .select((eb) => [eb.fn.countAll<number>().as("count"), eb.fn.max<Date | null>("created_at").as("lastFailedAt")])
      .executeTakeFirstOrThrow()
  }

  /** Tous les types : un PIN réinitialisé lève aussi le verrou du second facteur. */
  async clearFailures({ contact }: { contact: string }): Promise<number> {
    const deleted = await db()
      .deleteFrom("login_attempts")
      .where("contact", "=", stored(contact))
      .where("succeeded", "=", false)
      .executeTakeFirst()
    return Number(deleted.numDeletedRows)
  }

  /** Le numéro libéré ne doit pas léguer ses échecs, ni son verrou, à qui le reprendra. */
  async destroyAllFor({ userId, contact }: { userId: number; contact: string | null }): Promise<number> {
    const number = contact?.trim() ? [stored(contact)] : []
    const deleted = await db()
      .deleteFrom("login_attempts")
      .where((eb) => eb.or([eb("user_id", "=", userId), ...number.map((value) => eb("contact", "=", value))]))
      .executeTakeFirst()
    return Number(deleted.numDeletedRows)
  }
}
