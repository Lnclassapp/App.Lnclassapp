import { parseIso8601 } from "./envelope.ts"
import { isObject, type JsonObject, own } from "./json.ts"
import type { KeyGenerator } from "./keys.ts"
import { messageEncryptor } from "./message-encryptor.ts"

const PURPOSE = "offline_pack"
const DAY = 24 * 60 * 60 * 1000
const LIFETIME = 30 * DAY
// L'enveloppe vit plus longtemps que le jeton : un jeton périmé se lit encore, et l'élève lit « expiré », pas « altéré ».
const ENVELOPE_LIFETIME = 365 * DAY

export type PackClaims = { studentId: number; exerciseId: number; digest: string; issuedAt: Date }
export type PackToken = { status: "valid" | "expired"; claims: PackClaims }

export type OfflinePackSigner = {
  sign: (claims: PackClaims, now?: Date) => string
  /** null : jeton altéré, ou enveloppe périmée. Toujours regarder status : « expired » n'autorise rien. */
  read: (token: unknown, now?: Date) => PackToken | null
}

/** Repositories::Assessment::OfflinePackSigner. */
export const offlinePackSigner = (keys: KeyGenerator): OfflinePackSigner => {
  const encryptor = messageEncryptor(keys.generateKey(PURPOSE, 32))
  return {
    sign({ studentId, exerciseId, digest, issuedAt }, now = new Date()) {
      const payload = {
        student_id: studentId,
        exercise_id: exerciseId,
        digest,
        issued_at: rubyIso8601(issuedAt),
        expires_at: rubyIso8601(new Date(now.getTime() + LIFETIME)),
      }
      return encryptor.encrypt(payload, { purpose: PURPOSE, expiresAt: new Date(now.getTime() + ENVELOPE_LIFETIME) })
    },
    read(token, now = new Date()) {
      const payload = encryptor.decrypt(token, PURPOSE, now)
      const claims = isObject(payload) ? claimsOf(payload) : null
      const expiresAt = isObject(payload) ? dateAt(payload, "expires_at") : null
      return claims && expiresAt && { status: now < expiresAt ? "valid" : "expired", claims }
    },
  }
}

const claimsOf = (payload: JsonObject): PackClaims | null => {
  const [studentId, exerciseId, digest] = [own(payload, "student_id"), own(payload, "exercise_id"), own(payload, "digest")]
  const issuedAt = dateAt(payload, "issued_at")
  if (typeof studentId !== "number" || typeof exerciseId !== "number" || typeof digest !== "string" || !issuedAt) return null
  return { studentId, exerciseId, digest, issuedAt }
}

const dateAt = (payload: JsonObject, key: string): Date | null => {
  const value = own(payload, key)
  return typeof value === "string" ? parseIso8601(value) : null
}

/** Time#iso8601 : sans millisecondes. */
const rubyIso8601 = (date: Date): string => date.toISOString().replace(/\.\d{3}Z$/, "Z")
