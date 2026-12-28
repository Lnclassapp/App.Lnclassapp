import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"

const IV_BYTES = 12
const TAG_BYTES = 16

export type Sealed = { data: Buffer; iv: Buffer; tag: Buffer }

export const seal = (key: Uint8Array, clear: Uint8Array, iv: Buffer = randomBytes(IV_BYTES)): Sealed => {
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES })
  const data = Buffer.concat([cipher.update(clear), cipher.final()])
  return { data, iv, tag: cipher.getAuthTag() }
}

/** null si le tag ne correspond pas. Node accepterait un tag tronqué, donc falsifiable : seuls 16 octets passent. */
export const open = (key: Uint8Array, { data, iv, tag }: Sealed): Buffer | null => {
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) return null
  const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES }).setAuthTag(tag)
  const clear = decipher.update(data)
  try {
    return Buffer.concat([clear, decipher.final()])
  } catch {
    return null // final() ne lève que pour un tag faux
  }
}
