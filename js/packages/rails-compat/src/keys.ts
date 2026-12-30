import { pbkdf2Sync } from "node:crypto"

/** ActiveSupport::KeyGenerator avec SHA-256 (load_defaults 7.0 et plus). */
export const deriveKey = (secret: string, salt: string, length = 64, rounds = 1000): Buffer =>
  pbkdf2Sync(secret, salt, rounds, length, "sha256")

export type KeyGenerator = { generateKey: (salt: string, length?: number) => Buffer }

/** Garde les clés dérivées : une dérivation coûte environ une milliseconde, à ne payer qu'une fois. */
export const keyGenerator = (secretKeyBase: string): KeyGenerator => {
  if (secretKeyBase.length < 30) throw new RangeError("secret_key_base trop court")
  const cache = new Map<string, Buffer>()
  return {
    generateKey(salt, length = 64) {
      const id = `${length}:${salt}`
      const key = cache.get(id) ?? deriveKey(secretKeyBase, salt, length)
      cache.set(id, key)
      return key
    },
  }
}
