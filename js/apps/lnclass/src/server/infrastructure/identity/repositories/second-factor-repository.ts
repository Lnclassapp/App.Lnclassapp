import { db, isUniqueViolation, transaction } from "@lnclass/db"
import type {
  SecondFactorEnrollment,
  SecondFactorRepositoryPort,
  SecondFactorState,
} from "@lnclass/domain/identity/ports/second-factor-repository-port"
import type { AttributeCipher } from "@lnclass/rails-compat"
import { provisioningUri, randomTotpSecret, verifyTotp } from "./totp.ts"

const ISSUER = "Lnclass"

/** cipher : activeRecordEncryption(…).randomized ; environment : RAILWAY_ENVIRONMENT_NAME, sinon l'environnement de Rails. */
export type SecondFactorSettings = { cipher: AttributeCipher; environment: string }

export class SecondFactorRepository implements SecondFactorRepositoryPort {
  readonly #cipher: AttributeCipher
  readonly #issuer: string

  constructor({ cipher, environment }: SecondFactorSettings) {
    this.#cipher = cipher
    this.#issuer = SecondFactorRepository.issuer(environment)
  }

  /**
   * ADR-0031 : « Lnclass » en production, « Lnclass (Develop) » ailleurs, pour que l'application d'authentification ne
   * confonde pas deux environnements qui partagent un numéro. « : » sépare l'émetteur du libellé : il est retiré du nom.
   */
  static issuer(environment: string): string {
    const name = environment.replaceAll(":", "")
    return name.toLowerCase() === "production" ? ISSUER : `${ISSUER} (${name})`
  }

  async stateFor({ userId }: { userId: number }): Promise<SecondFactorState | null> {
    const credential = await db().selectFrom("totp_credentials").select("confirmed_at").where("user_id", "=", userId).executeTakeFirst()
    if (!credential) return null
    const { left } = await db()
      .selectFrom("backup_codes")
      .select((eb) => eb.fn.countAll<number>().as("left"))
      .where("user_id", "=", userId)
      .where("used_at", "is", null)
      .executeTakeFirstOrThrow()
    return { confirmed: credential.confirmed_at !== null, backupCodesLeft: left }
  }

  /**
   * Un secret non confirmé est réutilisé : rouvrir la page d'activation ne rend pas faux le QR code déjà affiché.
   * Un secret confirmé n'est jamais remplacé : l'index unique refuse la nouvelle ligne.
   */
  async beginEnrollment({ userId, label }: { userId: number; label: string | null }): Promise<SecondFactorEnrollment> {
    const secret = (await this.unconfirmedSecret(userId)) ?? (await this.#createSecret(userId))
    return { secret, provisioningUri: provisioningUri({ secret, issuer: this.#issuer, label }) }
  }

  /** Le pas n'est enregistré que s'il dépasse le dernier accepté : un code rejoué, même en parallèle, est refusé. */
  async verifyCode({ userId, code, now }: { userId: number; code: string; now: Date }): Promise<number | null> {
    const credential = await db().selectFrom("totp_credentials").select(["id", "secret"]).where("user_id", "=", userId).executeTakeFirst()
    if (!credential) return null
    const step = verifyTotp(this.#open(credential.secret), code, now)
    if (step === null) return null
    const claimed = await db()
      .updateTable("totp_credentials")
      .set({ last_used_step: step, updated_at: now })
      .where("id", "=", credential.id)
      .where((eb) => eb.or([eb("last_used_step", "is", null), eb("last_used_step", "<", step)]))
      .executeTakeFirst()
    return Number(claimed.numUpdatedRows) === 1 ? step : null
  }

  async confirm(input: { userId: number; backupCodeDigests: readonly string[]; at: Date }): Promise<boolean> {
    const { userId, backupCodeDigests, at } = input
    await db().updateTable("totp_credentials").set({ confirmed_at: at, updated_at: at }).where("user_id", "=", userId).execute()
    await db().deleteFrom("backup_codes").where("user_id", "=", userId).execute()
    const rows = backupCodeDigests.map((digest) => ({ user_id: userId, code_digest: digest, created_at: at }))
    if (rows.length > 0) await db().insertInto("backup_codes").values(rows).execute()
    return true
  }

  async consumeBackupCode({ userId, codeDigest, at }: { userId: number; codeDigest: string; at: Date }): Promise<boolean> {
    const used = await db()
      .updateTable("backup_codes")
      .set({ used_at: at })
      .where("user_id", "=", userId)
      .where("code_digest", "=", codeDigest)
      .where("used_at", "is", null)
      .executeTakeFirst()
    return used.numUpdatedRows > 0n
  }

  async reset({ userId }: { userId: number }): Promise<boolean> {
    await db().deleteFrom("backup_codes").where("user_id", "=", userId).execute()
    await db().deleteFrom("totp_credentials").where("user_id", "=", userId).execute()
    return true
  }

  protected async unconfirmedSecret(userId: number): Promise<string | null> {
    const row = await db()
      .selectFrom("totp_credentials")
      .select("secret")
      .where("user_id", "=", userId)
      .where("confirmed_at", "is", null)
      .executeTakeFirst()
    return row ? this.#open(row.secret) : null
  }

  /**
   * Deux affichages simultanés : le second relit le secret du premier. Le point de sauvegarde garde la transaction englobante
   * utilisable après le refus de l'index ; seul un secret confirmé laisse l'erreur remonter.
   */
  async #createSecret(userId: number): Promise<string> {
    const secret = randomTotpSecret()
    const now = new Date()
    const values = { user_id: userId, secret: this.#cipher.encrypt(secret), created_at: now, updated_at: now }
    try {
      await transaction(() => db().insertInto("totp_credentials").values(values).execute(), { requiresNew: true })
      return secret
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      const first = await this.unconfirmedSecret(userId)
      if (first === null) throw error
      return first
    }
  }

  #open(stored: string): string {
    const opened = this.#cipher.open(stored)
    if (!opened.ok) throw new Error(`secret TOTP illisible : ${opened.reason}`)
    return opened.text
  }
}
