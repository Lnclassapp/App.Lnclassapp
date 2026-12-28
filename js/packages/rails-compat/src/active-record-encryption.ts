import { createHash, createHmac } from "node:crypto"
import { deflateSync, inflateSync } from "node:zlib"
import { decodeBase64 } from "./base64.ts"
import { open, type Sealed, seal } from "./gcm.ts"
import { decodeUtf8, isObject, type JsonObject, own, parseJson } from "./json.ts"
import { deriveKey } from "./keys.ts"

const ROUNDS = 2 ** 16
const COMPRESS_ABOVE = 140
const MAX_STORED_LENGTH = 256 * 1024
const MAX_CLEAR_BYTES = 1024 * 1024
/** Un secret tiré par Ruby (Base32, hexadécimal) peut porter l'encodage US-ASCII : Rails l'écrit alors dans l'en-tête « e ». */
const TEXT_ENCODINGS = new Set(["UTF-8", "US-ASCII", "ASCII-8BIT"])

export type EncryptionSecrets = {
  /** Plusieurs clés si Rails en a fait tourner : la dernière chiffre, toutes déchiffrent. */
  primaryKey: string | readonly string[]
  deterministicKey: string
  keyDerivationSalt: string
}

/** format : pas une valeur chiffrée par Rails. key : clé inconnue. tag : clé ou contenu faux. text : déchiffré, mais pas du texte. */
export type Unreadable = "format" | "key" | "tag" | "text"
export type Opened = { ok: true; text: string } | { ok: false; reason: Unreadable }

export type AttributeCipher = {
  encrypt: (text: string) => string
  /** null si la valeur est illisible. */
  decrypt: (stored: unknown) => string | null
  /** Comme decrypt, avec la raison du refus. */
  open: (stored: unknown) => Opened
}

/** Active Record Encryption : encrypts :champ, et encrypts :champ, deterministic: true. */
export const activeRecordEncryption = (secrets: EncryptionSecrets): { randomized: AttributeCipher; deterministic: AttributeCipher } => {
  const derive = (password: string): Buffer => deriveKey(password, secrets.keyDerivationSalt, 32, ROUNDS)
  const primaryKeys = [secrets.primaryKey].flat().map(derive)
  return {
    randomized: attributeCipher(primaryKeys, false),
    deterministic: attributeCipher([derive(secrets.deterministicKey)], true),
  }
}

const attributeCipher = (keys: Buffer[], deterministic: boolean): AttributeCipher => {
  const current = keys.at(-1)
  if (!current) throw new RangeError("aucune clé de chiffrement")
  const openStored = (stored: unknown): Opened => {
    const message = parseMessage(stored)
    if (!message) return { ok: false, reason: "format" }
    const candidates = message.keyId === null ? keys : keys.filter((key) => keyId(key) === message.keyId)
    if (candidates.length === 0) return { ok: false, reason: "key" }
    for (const key of candidates) {
      const clear = open(key, message.sealed)
      if (clear) return toText(clear, message.compressed)
    }
    return { ok: false, reason: "tag" }
  }
  return {
    encrypt: (text) => encrypt(current, text, deterministic),
    open: openStored,
    decrypt(stored) {
      const opened = openStored(stored)
      return opened.ok ? opened.text : null
    },
  }
}

const encrypt = (key: Buffer, text: string, deterministic: boolean): string => {
  const bytes = Buffer.from(text, "utf8")
  const compress = bytes.length > COMPRESS_ABOVE
  // La compression de Node et celle de Ruby peuvent différer d'un octet : la recherche par égalité ne trouverait plus la ligne.
  if (compress && deterministic) throw new RangeError("valeur déterministe de plus de 140 octets")
  const clear = compress ? deflateSync(bytes) : bytes
  // Même texte, même IV : c'est ce qui permet la recherche par égalité.
  const iv = deterministic ? createHmac("sha256", key).update(clear).digest().subarray(0, 12) : undefined
  const { data, iv: used, tag } = seal(key, clear, iv)
  const header = { iv: used.toString("base64"), at: tag.toString("base64"), ...(compress && { c: true }) }
  return JSON.stringify({ p: data.toString("base64"), h: header })
}

type Message = { sealed: Sealed; compressed: boolean; keyId: string | null }

const parseMessage = (stored: unknown): Message | null => {
  if (typeof stored !== "string" || stored.length > MAX_STORED_LENGTH) return null
  const root = parseJson(stored)
  const headers = isObject(root) ? own(root, "h") : undefined
  if (!isObject(root) || !isObject(headers)) return null
  const [data, iv, tag] = [bytesAt(root, "p"), bytesAt(headers, "iv"), bytesAt(headers, "at")]
  if (!data || !iv || !tag || tag.length !== 16 || iv.length !== 12) return null
  const encoding = bytesAt(headers, "e")
  if (own(headers, "e") !== undefined && !TEXT_ENCODINGS.has(encoding?.toString("latin1") ?? "")) return null
  const id = own(headers, "i")
  return {
    sealed: { data, iv, tag },
    compressed: own(headers, "c") === true,
    keyId: id === undefined ? null : (bytesAt(headers, "i")?.toString("latin1") ?? ""),
  }
}

const bytesAt = (object: JsonObject, key: string): Buffer | null => {
  const value = own(object, key)
  return typeof value === "string" ? decodeBase64(value) : null
}

/** ActiveRecord::Encryption::Key#id, écrit seulement avec store_key_references. */
const keyId = (key: Buffer): string => createHash("sha1").update(key).digest("hex").slice(0, 4)

const toText = (clear: Buffer, compressed: boolean): Opened => {
  const bytes = compressed ? inflate(clear) : clear
  const text = bytes && decodeUtf8(bytes)
  return text === null ? { ok: false, reason: "text" } : { ok: true, text }
}

const inflate = (bytes: Buffer): Buffer | null => {
  try {
    return inflateSync(bytes, { maxOutputLength: MAX_CLEAR_BYTES })
  } catch {
    return null // flux abîmé, ou plus d'un mégaoctet
  }
}
