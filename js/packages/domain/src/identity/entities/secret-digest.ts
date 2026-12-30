import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"

const TOKEN_BYTES = 32

export const SecretDigest = {
  TOKEN_BYTES,

  hmac: (value: string | null, { key }: { key: string | Uint8Array }): string =>
    createHmac("sha256", key)
      .update(value ?? "")
      .digest("hex"),

  /** À temps constant ; la longueur seule peut fuir, comme en Rails. */
  secureCompare(left: string | null, right: string | null): boolean {
    if (left === null || right === null) return false
    const [a, b] = [Buffer.from(left), Buffer.from(right)]
    return a.length === b.length && timingSafeEqual(a, b)
  },

  /** Jeton de session : 32 octets aléatoires, encodés pour un cookie. */
  generateToken: (): string => randomBytes(TOKEN_BYTES).toString("base64url"),
}
