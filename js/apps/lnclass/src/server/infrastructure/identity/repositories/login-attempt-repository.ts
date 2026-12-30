import { db, sql, transaction } from "@lnclass/db"
import {
  type AttemptClaim,
  LOGIN_ATTEMPT_KINDS,
  type LoginAttempt,
  type LoginAttemptKind,
  type LoginAttemptRepositoryPort,
} from "@lnclass/domain/identity/ports/login-attempt-repository-port"
import { boundedPresence, firstCharacters } from "./bounded-text.ts"

type LoginFailures = { readonly count: number; readonly lastFailedAt: Date | null }

/** Un numéro non normalisé est gardé brut, coupé à la taille de la colonne. */
const stored = (contact: string): string => firstCharacters(contact, 20)

export class LoginAttemptRepository implements LoginAttemptRepositoryPort {
  /**
   * Verrou consultatif de transaction sur (numéro, type) : des envois simultanés passent un par un, chacun lit les échecs réservés
   * par les autres. Il ne couvre que la lecture et l'écriture, jamais le calcul du code.
   */
  async claim(input: LoginAttempt & { isAllowed: (failures: number) => boolean }): Promise<AttemptClaim> {
    const { userId, ip, kind, at, isAllowed } = input
    if (!LOGIN_ATTEMPT_KINDS.includes(kind)) throw new RangeError(`type de tentative inconnu : ${kind}`)
    const contact = stored(input.contact)
    return transaction(async () => {
      await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`login_attempt:${kind}:${contact}`}, 0))`.execute(db())
      const { count: failures } = await this.consecutiveFailures({ contact, kind })
      if (!isAllowed(failures)) return { attemptId: null, failures }
      const { id } = await db()
        .insertInto("login_attempts")
        .values({ contact, user_id: userId, succeeded: false, kind, ip_address: boundedPresence(ip, 45), created_at: at })
        .returning("id")
        .executeTakeFirstOrThrow()
      return { attemptId: id, failures }
    })
  }

  async confirm({ attemptId, userId }: { attemptId: number; userId: number }): Promise<boolean> {
    const updated = await db()
      .updateTable("login_attempts")
      .set({ succeeded: true, user_id: userId })
      .where("id", "=", attemptId)
      .executeTakeFirst()
    return updated.numUpdatedRows > 0
  }

  async release({ attemptId }: { attemptId: number }): Promise<boolean> {
    const deleted = await db().deleteFrom("login_attempts").where("id", "=", attemptId).executeTakeFirst()
    return deleted.numDeletedRows > 0
  }

  /** Échecs de ce type depuis le dernier succès du contact. Le dernier succès se compare en base : lu en JavaScript, il perdrait ses microsecondes. */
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
