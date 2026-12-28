import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"

/** La part de ROTP que Rails utilise : HMAC-SHA1, 6 chiffres, pas de 30 secondes (RFC 6238). */
export const TOTP_INTERVAL = 30

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"

/** ROTP::Base32.random : 20 octets, 32 caractères sans remplissage. */
export const randomTotpSecret = (): string => {
  const bits = [...randomBytes(20)].map((byte) => byte.toString(2).padStart(8, "0")).join("")
  return (bits.match(/.{5}/g) ?? []).map((quint) => ALPHABET[Number.parseInt(quint, 2)]).join("")
}

const decodeBase32 = (secret: string): Buffer => {
  const bits = [...secret.replaceAll("=", "").toUpperCase()].map((character) => {
    const value = ALPHABET.indexOf(character)
    if (value < 0) throw new RangeError("secret TOTP : caractère hors Base32")
    return value.toString(2).padStart(5, "0")
  })
  return Buffer.from((bits.join("").match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)))
}

export const totpStep = (at: Date): number => Math.floor(Math.floor(at.getTime() / 1000) / TOTP_INTERVAL)

export const totpCode = (secret: string, step: number): string => {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const hmac = createHmac("sha1", decodeBase32(secret)).update(counter).digest()
  const code = hmac.readUInt32BE(hmac.readUInt8(hmac.length - 1) & 0xf) & 0x7fffffff
  return String(code % 1_000_000).padStart(6, "0")
}

/** Le pas accepté, à ±1 près, ou null. Comme ROTP, tous les pas sont comparés et le dernier qui correspond gagne. */
export const verifyTotp = (secret: string, code: string, at: Date): number | null => {
  const now = totpStep(at)
  let accepted: number | null = null
  for (const step of [now - 1, now, now + 1]) if (sameCode(code, totpCode(secret, step))) accepted = step
  return accepted
}

const sameCode = (given: string, expected: string): boolean => {
  const [left, right] = [Buffer.from(given), Buffer.from(expected)]
  return left.length === right.length && timingSafeEqual(left, right)
}

/** L'adresse otpauth du QR code, encodée comme ERB::Util.url_encode. */
export const provisioningUri = (input: { secret: string; issuer: string; label: string | null }): string => {
  const issuer = input.issuer.trim().replaceAll(":", "_")
  const account = (input.label ?? "").trimEnd().replaceAll(":", "_")
  return `otpauth://totp/${urlEncode(issuer)}:${urlEncode(account)}?secret=${urlEncode(input.secret)}&issuer=${urlEncode(issuer)}`
}

const urlEncode = (text: string): string =>
  encodeURIComponent(text).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)
