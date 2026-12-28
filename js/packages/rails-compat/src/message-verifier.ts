import { createHmac } from "node:crypto"
import { decodeBase64, decodeBase64Url, padded } from "./base64.ts"
import { safeEqual } from "./digest.ts"
import { type Claims, type EnvelopeStyle, unwrap, wrap } from "./envelope.ts"
import type { Json } from "./json.ts"

const SEPARATOR = "--"
const DIGEST_LENGTH = 40 // HMAC-SHA1 en hexadécimal : le réglage par défaut de MessageVerifier et des cookies signés
export const MAX_MESSAGE_LENGTH = 16 * 1024

export type VerifierOptions = {
  /** base64url-padded : les identifiants signés de GlobalID gardent leurs « = ». */
  encoding?: "base64" | "base64url" | "base64url-padded"
  style?: EnvelopeStyle
}

export type MessageVerifier = {
  generate: (value: Json, claims: Claims) => string
  /** null pour tout jeton altéré, périmé, trop long ou fait pour un autre but. Ne lève jamais. */
  verified: (token: unknown, purpose: string, now?: Date) => Json
}

/** ActiveSupport::MessageVerifier (JSON, SHA-1). */
export const messageVerifier = (key: Uint8Array, { encoding = "base64", style = "message" }: VerifierOptions = {}): MessageVerifier => {
  const digest = (body: string): string => createHmac("sha1", key).update(body).digest("hex")
  const encode = (text: string): string => {
    const body = Buffer.from(text).toString(encoding === "base64" ? "base64" : "base64url")
    return encoding === "base64url-padded" ? padded(body) : body
  }
  return {
    generate(value, claims) {
      const body = encode(wrap(value, claims, style))
      return `${body}${SEPARATOR}${digest(body)}`
    },
    verified(token, purpose, now = new Date()) {
      if (typeof token !== "string" || token.length > MAX_MESSAGE_LENGTH) return null
      // La signature se lit depuis la fin : en base64url, le corps peut lui-même contenir « -- ».
      const at = token.length - DIGEST_LENGTH - SEPARATOR.length
      if (at < 1 || token.slice(at, at + SEPARATOR.length) !== SEPARATOR) return null
      const body = token.slice(0, at)
      if (!safeEqual(digest(body), token.slice(at + SEPARATOR.length))) return null
      const bytes = decodeBase64(body) ?? decodeBase64Url(body)
      return bytes && unwrap(bytes, purpose, now)
    },
  }
}
