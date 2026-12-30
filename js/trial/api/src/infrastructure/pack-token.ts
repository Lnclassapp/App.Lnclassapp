// Le jeton d'un paquet de corrigé : chiffré et authentifié (AES-256-GCM), illisible et inaltérable pour le téléphone.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import { z } from "zod"
import { MAX_AGE_MS } from "../domain/copy-window.ts"
import type { PackSigner } from "../domain/ports.ts"
import { deriveKey } from "./keys.ts"

const CIPHER = "aes-256-gcm"
const IV_BYTES = 12
const TAG_BYTES = 16
const CONTEXT = Buffer.from("offline_pack.v1")

const Payload = z.object({ s: z.string(), e: z.string(), d: z.string(), i: z.iso.datetime() })

export function packSigner(secret: string): PackSigner {
  const key = deriveKey(secret, "offline_pack")

  function open(token: string): z.infer<typeof Payload> | null {
    const bytes = Buffer.from(token, "base64url")
    if (bytes.length <= IV_BYTES + TAG_BYTES) return null
    const decipher = createDecipheriv(CIPHER, key, bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES })
    decipher.setAAD(CONTEXT)
    decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES))
    const start = decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES))
    try {
      return Payload.parse(JSON.parse(Buffer.concat([start, decipher.final()]).toString("utf8")))
    } catch {
      return null // Altéré, ou signé avec un autre secret : un jeton qui n'est pas de nous.
    }
  }

  return {
    sign(pack) {
      const iv = randomBytes(IV_BYTES)
      const cipher = createCipheriv(CIPHER, key, iv, { authTagLength: TAG_BYTES })
      cipher.setAAD(CONTEXT)
      const payload: z.infer<typeof Payload> = {
        s: pack.student_public_id,
        e: pack.exercise_public_id,
        d: pack.digest,
        i: pack.issued_at.toISOString(),
      }
      const sealed = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()])
      return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64url")
    },
    check(token, now) {
      const payload = open(token)
      if (payload === null) return { state: "invalid" }
      const issuedAt = new Date(payload.i)
      if (issuedAt.getTime() + MAX_AGE_MS <= now.getTime()) return { state: "expired" }
      const pack = { student_public_id: payload.s, exercise_public_id: payload.e, digest: payload.d, issued_at: issuedAt }
      return { state: "valid", pack }
    },
  }
}
