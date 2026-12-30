import type { Json } from "./json.ts"
import type { KeyGenerator } from "./keys.ts"
import { messageEncryptor } from "./message-encryptor.ts"
import { messageVerifier } from "./message-verifier.ts"

/** La limite de Rails (ActionDispatch::Cookies::MAX_COOKIE_SIZE) : au-delà, le navigateur jette le cookie. */
export const MAX_COOKIE_BYTES = 4096
const MAX_RAW_LENGTH = 3 * MAX_COOKIE_BYTES // tout percent-encodé

export type CookieJar = {
  /** raw : la valeur de l'en-tête Cookie, encore percent-encodée. null si elle est invalide. */
  readSigned: (name: string, raw: string | undefined, now?: Date) => Json
  readEncrypted: (name: string, raw: string | undefined, now?: Date) => Json
  /** Rend la valeur à poser dans Set-Cookie, déjà percent-encodée. */
  writeSigned: (name: string, value: Json, expiresAt?: Date) => string
  writeEncrypted: (name: string, value: Json, expiresAt?: Date) => string
}

/** cookies.signed et cookies.encrypted de Rails 8.1. */
export const cookieJar = (keys: KeyGenerator): CookieJar => {
  const signer = messageVerifier(keys.generateKey("signed cookie"), { style: "cookie" })
  const sealer = messageEncryptor(keys.generateKey("authenticated encrypted cookie", 32), "cookie")
  return {
    readSigned: (name, raw, now) => signer.verified(decodeCookie(raw), purposeOf(name), now),
    readEncrypted: (name, raw, now) => sealer.decrypt(decodeCookie(raw), purposeOf(name), now),
    writeSigned: (name, value, expiresAt) => encodeCookie(name, signer.generate(value, claims(name, expiresAt))),
    writeEncrypted: (name, value, expiresAt) => encodeCookie(name, sealer.encrypt(value, claims(name, expiresAt))),
  }
}

const purposeOf = (name: string): string => `cookie.${name}`
const claims = (name: string, expiresAt: Date | undefined) => ({ purpose: purposeOf(name), ...(expiresAt && { expiresAt }) })

const encodeCookie = (name: string, value: string): string => {
  // Même refus que Rails : mieux vaut une erreur ici qu'un cookie jeté en silence par le navigateur.
  if (Buffer.byteLength(name) + value.length > MAX_COOKIE_BYTES) throw new RangeError(`cookie ${name} trop grand`)
  return encodeURIComponent(value)
}

const decodeCookie = (raw: string | undefined): string | null => {
  if (raw === undefined || raw.length > MAX_RAW_LENGTH) return null
  try {
    return decodeURIComponent(raw)
  } catch (error) {
    if (error instanceof URIError) return null // « % » mal formé, envoyé par le client
    throw error
  }
}
