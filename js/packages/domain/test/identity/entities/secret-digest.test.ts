import { expect, test } from "vitest"
import { SecretDigest } from "../../../src/identity/entities/secret-digest.ts"

test("calcule un HMAC-SHA256 hexadécimal dépendant de la clé, le même que Rails", () => {
  const digest = SecretDigest.hmac("12345678", { key: "k1" })
  expect(digest).toBe("69f6840c270e7f3264782927f49d54b4582b3a9bb255acef0376ae205b2f7463")
  expect(SecretDigest.hmac("12345678", { key: "k2" })).not.toBe(digest)
})

test("compare à temps constant, et refuse null", () => {
  expect(SecretDigest.secureCompare("abc", "abc")).toBe(true)
  expect(SecretDigest.secureCompare("abc", "abd")).toBe(false)
  expect(SecretDigest.secureCompare("abc", "abcd")).toBe(false)
  expect(SecretDigest.secureCompare(null, "abc")).toBe(false)
  expect(SecretDigest.secureCompare("abc", null)).toBe(false)
})

test("génère un jeton de session de 32 octets, jamais deux fois le même", () => {
  const token = SecretDigest.generateToken()
  expect(token).toMatch(/^[\w-]{43}$/)
  expect(Buffer.from(token, "base64url")).toHaveLength(32)
  expect(SecretDigest.generateToken()).not.toBe(token)
})
