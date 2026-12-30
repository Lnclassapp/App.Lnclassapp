import { decodeBase64 } from "./base64.ts"
import { decodeUtf8, isObject, type Json, own, parseJson } from "./json.ts"

export type Claims = {
  purpose: string
  /** Absent : le message n'expire pas. */
  expiresAt?: Date
}

/** Les deux enveloppes d'ActiveSupport : « message » (JSON en base64) pour les cookies, « data » pour les vérificateurs. */
export type EnvelopeStyle = "cookie" | "message"

export const wrap = (value: Json, { purpose, expiresAt }: Claims, style: EnvelopeStyle): string => {
  if (purpose === "") throw new RangeError("but manquant")
  const exp = expiresAt?.toISOString()
  // Rails reconnaît l'enveloppe des cookies à ses premiers caractères : « message » doit rester la première clé.
  return style === "cookie"
    ? JSON.stringify({ _rails: { message: Buffer.from(JSON.stringify(value)).toString("base64"), exp: exp ?? null, pur: purpose } })
    : JSON.stringify({ _rails: { data: value, ...(exp === undefined ? {} : { exp }), pur: purpose } })
}

/** null pour toute enveloppe absente, mal formée, périmée ou faite pour un autre but. */
export const unwrap = (bytes: Uint8Array, purpose: string, now: Date): Json => {
  const envelope = parse(bytes)
  const rails = isObject(envelope) ? own(envelope, "_rails") : undefined
  if (!isObject(rails) || purpose === "" || own(rails, "pur") !== purpose || !alive(own(rails, "exp"), now)) return null
  const message = own(rails, "message")
  if (message === undefined) return own(rails, "data") ?? null
  const inner = typeof message === "string" ? decodeBase64(message) : null
  return (inner && parse(inner)) ?? null
}

const parse = (bytes: Uint8Array): Json | undefined => {
  const text = decodeUtf8(bytes)
  return text === null ? undefined : parseJson(text)
}

const alive = (exp: Json | undefined, now: Date): boolean => {
  if (exp === undefined || exp === null) return true
  const at = typeof exp === "string" ? parseIso8601(exp) : null
  return at !== null && now < at
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/

/** new Date() accepte bien plus que Time.iso8601 : on exige la forme que Rails écrit. */
export const parseIso8601 = (text: string): Date | null => {
  const at = ISO.test(text) ? new Date(text) : null
  return at === null || Number.isNaN(at.getTime()) ? null : at
}
