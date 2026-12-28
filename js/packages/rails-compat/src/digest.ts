import { createHmac, timingSafeEqual } from "node:crypto"
import type { KeyGenerator } from "./keys.ts"

/** Temps constant. Seule la longueur, qui n'est pas secrète, répond plus tôt. */
export const safeEqual = (left: string | Uint8Array, right: string | Uint8Array): boolean => {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

export const hmacHex = (key: Uint8Array, value: string): string => createHmac("sha256", key).update(value).digest("hex")

export type SecretDigest = {
  /** Empreinte gardée en base (sessions.token_digest, known_devices.token_digest). */
  digest: (token: string) => string
  /** Vrai si l'empreinte lue en base est celle du jeton. */
  matches: (token: string, stored: string | null) => boolean
}

/** Entities::Identity::SecretDigest, avec la clé de KnownDeviceCookie. */
export const secretDigest = (keys: KeyGenerator): SecretDigest => {
  const key = keys.generateKey("lnclass-secrets")
  const digest = (token: string): string => hmacHex(key, token)
  return { digest, matches: (token, stored) => stored !== null && safeEqual(digest(token), stored) }
}

/** OfflineHelper#offline_key_for : la clé opaque du compte sur l'appareil. */
export const offlineKeyFor = (keys: KeyGenerator, userId: number | bigint): string =>
  hmacHex(keys.generateKey("offline-key"), String(userId)).slice(0, 16)
