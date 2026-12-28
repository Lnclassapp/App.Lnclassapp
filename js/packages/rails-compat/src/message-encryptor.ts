import { decodeBase64 } from "./base64.ts"
import { type Claims, type EnvelopeStyle, unwrap, wrap } from "./envelope.ts"
import { open, seal } from "./gcm.ts"
import type { Json } from "./json.ts"
import { MAX_MESSAGE_LENGTH } from "./message-verifier.ts"

export type MessageEncryptor = {
  encrypt: (value: Json, claims: Claims) => string
  /** null pour tout message altéré, périmé, trop long ou fait pour un autre but. Ne lève jamais. */
  decrypt: (token: unknown, purpose: string, now?: Date) => Json
}

/** ActiveSupport::MessageEncryptor en AES-256-GCM (JSON). */
export const messageEncryptor = (key: Uint8Array, style: EnvelopeStyle = "message"): MessageEncryptor => {
  if (key.length !== 32) throw new RangeError("clé de 32 octets attendue")
  return {
    encrypt(value, claims) {
      const { data, iv, tag } = seal(key, Buffer.from(wrap(value, claims, style)))
      return [data, iv, tag].map((part) => part.toString("base64")).join("--")
    },
    decrypt(token, purpose, now = new Date()) {
      if (typeof token !== "string" || token.length > MAX_MESSAGE_LENGTH) return null
      const [data, iv, tag, ...extra] = token.split("--").map(decodeBase64)
      if (!data || !iv || !tag || extra.length > 0) return null
      const clear = open(key, { data, iv, tag })
      return clear && unwrap(clear, purpose, now)
    },
  }
}
