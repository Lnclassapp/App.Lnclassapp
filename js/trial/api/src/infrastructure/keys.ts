import { createHmac, hkdfSync } from "node:crypto"

export type KeyPurpose = "session" | "attempts" | "offline_pack"

/** Une clé par usage, tirée du secret : une empreinte d'un usage ne vaut rien pour un autre. */
export const deriveKey = (secret: string, purpose: KeyPurpose): Buffer =>
  Buffer.from(hkdfSync("sha256", secret, "lnclass-trial", purpose, 32))

export const hmac = (key: Buffer, value: string): Buffer => createHmac("sha256", key).update(value).digest()
