import { createHmac } from "node:crypto"
import { describe, expect, test } from "vitest"
import {
  cookieJar,
  type Json,
  keyGenerator,
  messageEncryptor,
  messageVerifier,
  offlineKeyFor,
  offlinePackSigner,
  secretDigest,
} from "../src/index.ts"
import { vectors } from "./vectors.ts"

const keys = keyGenerator(vectors.secret_key_base)
const jar = cookieJar(keys)
const now = new Date(vectors.now)
const later = new Date("2099-01-01T00:00:00Z")
const DAY = 86_400_000

describe("cookies de Rails", () => {
  const { raw, values, expired } = vectors.cookies

  test.each(["session_token", "device_token", "lnc_origin"])("signé : %s", (name) => {
    expect(jar.readSigned(name, raw[name], now)).toEqual(values[name])
  })

  test.each(["pending", "guest"])("chiffré : %s", (name) => {
    expect(jar.readEncrypted(name, raw[name], now)).toEqual(values[name])
  })

  test("périmés ou pris pour un autre cookie : refusés", () => {
    expect(jar.readSigned("device_token", expired.device_token, now)).toBeNull()
    expect(jar.readEncrypted("pending", expired.pending, now)).toBeNull()
    expect(jar.readSigned("device_token", raw.session_token, now)).toBeNull()
    expect(jar.readEncrypted("guest", raw.pending, now)).toBeNull()
  })

  test("l'expiration tombe à la milliseconde dite", () => {
    const token = jar.writeSigned("a", 1, now)
    expect(jar.readSigned("a", token, new Date(now.getTime() - 1))).toBe(1)
    expect(jar.readSigned("a", token, now)).toBeNull()
  })

  test("écrits par Node, relus par Node, accents et objets compris", () => {
    const value = { a: ["é<&>", null, true, 1.5], constructor: "x" }
    expect(jar.readSigned("a", jar.writeSigned("a", value))).toEqual(value)
    expect(jar.readEncrypted("a", jar.writeEncrypted("a", value, later))).toEqual(value)
  })

  test("un caractère changé, à n'importe quelle place : refusé", () => {
    const signed = decodeURIComponent(raw.session_token ?? "")
    const sealed = decodeURIComponent(raw.pending ?? "")
    const change = (text: string, at: number) => `${text.slice(0, at)}${text[at] === "A" ? "B" : "A"}${text.slice(at + 1)}`
    for (let at = 0; at < signed.length; at++)
      expect(jar.readSigned("session_token", encodeURIComponent(change(signed, at)), now)).toBeNull()
    for (let at = 0; at < sealed.length; at++) expect(jar.readEncrypted("pending", encodeURIComponent(change(sealed, at)), now)).toBeNull()
  })

  test("tag GCM raccourci ou IV d'une autre taille : refusés", () => {
    const [data, iv, tag] = decodeURIComponent(raw.pending ?? "").split("--")
    for (const size of [0, 4, 8, 12, 13, 14, 15]) {
      const short = Buffer.from(tag ?? "", "base64")
        .subarray(0, size)
        .toString("base64")
      expect(jar.readEncrypted("pending", encodeURIComponent([data, iv, short].join("--")), now)).toBeNull()
    }
    expect(jar.readEncrypted("pending", encodeURIComponent([data, "", tag].join("--")), now)).toBeNull()
  })

  test.each([
    undefined,
    "",
    "%",
    "%E0%A4%A",
    "%00",
    "--",
    "----",
    "a--b",
    "a--b--c",
    "a--b--c--d",
    "é",
    "=".repeat(50),
    "x".repeat(50_000),
  ])("valeur hostile : %j", (hostile) => {
    expect(jar.readSigned("a", hostile)).toBeNull()
    expect(jar.readEncrypted("a", hostile)).toBeNull()
  })

  test("au-delà de 4096 octets, l'écriture échoue tout de suite, sans montrer la valeur", () => {
    expect(() => jar.writeSigned("grand", "secret".repeat(1000))).toThrow(/^cookie grand trop grand$/)
  })
})

describe("message_verifier", () => {
  const key = keys.generateKey("revision_attempt")
  const verifier = messageVerifier(key)
  const { verifier: v } = vectors

  test("lit les jetons de Rails, en base64 et en base64url", () => {
    expect(verifier.verified(v.token, "revision_attempt", now)).toEqual(v.value)
    expect(v.url_safe).toMatch(/[-_].*--[0-9a-f]{40}$/)
    expect(verifier.verified(v.url_safe, "revision_attempt", now)).toBe(v.odd)
    expect(verifier.verified(v.forever, "revision_attempt", now)).toBe("sans-fin")
    expect(messageVerifier(keys.generateKey("signed_global_ids")).verified(v.signed_global_id, "attachable", now)).toMatch(
      /ArticleImage\/12$/,
    )
  })

  test("refuse un jeton périmé, sans but, ou d'un autre but", () => {
    expect(verifier.verified(v.expired, "revision_attempt", now)).toBeNull()
    expect(verifier.verified(v.no_purpose, "revision_attempt", now)).toBeNull()
    expect(verifier.verified(v.no_purpose, "", now)).toBeNull()
    expect(verifier.verified(v.token, "autre", now)).toBeNull()
    expect(verifier.verified(v.token, "", now)).toBeNull()
    expect(() => verifier.generate("x", { purpose: "" })).toThrow(RangeError)
  })

  test("un corps base64url qui contient « -- » se relit", () => {
    const urlSafe = messageVerifier(key, { encoding: "base64url" })
    const values = ["", "a", "aa"].map((shift) => shift + "\uffbe".repeat(9))
    const tokens = values.map((value) => urlSafe.generate(value, { purpose: "p" }))
    expect(tokens.some((token) => token.slice(0, -42).includes("--"))).toBe(true)
    expect(tokens.map((token) => urlSafe.verified(token, "p"))).toEqual(values)
  })

  test("un jeton trop long est refusé, même bien signé", () => {
    const token = verifier.generate("x".repeat(20_000), { purpose: "p" })
    expect(verifier.verified(token, "p")).toBeNull()
  })

  test.each([undefined, null, 3, {}, [], "", "--", `--${"0".repeat(40)}`, `a--${"0".repeat(39)}`, "x".repeat(20_000)])(
    "jeton hostile : %j",
    (token) => {
      expect(verifier.verified(token, "p")).toBeNull()
    },
  )

  // Signés avec la bonne clé : seul le contenu est faux. Un bogue de Rails ou de Node ne doit pas faire tomber la requête.
  const forged = (text: string | Buffer): string => {
    const body = Buffer.from(text).toString("base64")
    return `${body}--${createHmac("sha1", key).update(body).digest("hex")}`
  }
  test.each([
    "",
    "pas du json",
    "null",
    "1",
    "[]",
    "{}",
    '{"_rails":null}',
    '{"_rails":[]}',
    '{"_rails":"x"}',
    '{"_rails":{"pur":"p"}}',
    '{"_rails":{"data":1}}',
    '{"_rails":{"data":1,"pur":["p"]}}',
    '{"_rails":{"data":1,"pur":"p","exp":12}}',
    '{"_rails":{"data":1,"pur":"p","exp":"demain"}}',
    '{"_rails":{"data":1,"pur":"p","exp":"2099"}}',
    '{"_rails":{"data":1,"pur":"p","exp":"2099-99-99T00:00:00Z"}}',
    '{"_rails":{"data":1,"pur":"p","exp":false}}',
    '{"_rails":{"message":3,"pur":"p"}}',
    '{"_rails":{"message":"***","pur":"p"}}',
    '{"_rails":{"message":"e30x","pur":"p"}}',
    '{"__proto__":{"_rails":{"data":1,"pur":"p"}}}',
    '{"_rails":{"__proto__":{"data":1,"pur":"p"}}}',
    Buffer.from([0x22, 0xff, 0x22]),
  ])("contenu inattendu, bien signé : %s", (text) => {
    expect(verifier.verified(forged(text), "p")).toBeNull()
  })
  test("un but vide n'est jamais un but", () => {
    expect(verifier.verified(forged('{"_rails":{"data":1,"pur":""}}'), "")).toBeNull()
  })
  test("le même montage, bien formé, passe", () => {
    expect(verifier.verified(forged('{"_rails":{"data":1,"pur":"p","exp":"2099-01-01T00:00:00.000Z"}}'), "p")).toBe(1)
  })
  test("une clé __proto__ dans les données ne change aucun prototype", () => {
    const value = verifier.verified(forged('{"_rails":{"data":{"__proto__":{"admin":true}},"pur":"p"}}'), "p") as { [key: string]: Json }
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype)
    expect(value.admin).toBeUndefined()
    expect(({} as Record<string, unknown>).admin).toBeUndefined()
  })
})

describe("paquet hors ligne", () => {
  const signer = offlinePackSigner(keys)
  const claims = { studentId: 9, exerciseId: 42, digest: "0123456789abcdef", issuedAt: now }
  const at = (days: number) => new Date(now.getTime() + days * DAY)

  test("les deux échéances de Rails : 30 jours pour le contenu, 365 pour l'enveloppe", () => {
    expect(signer.read(vectors.offline_pack, now)).toEqual({ status: "valid", claims })
    expect(signer.read(vectors.offline_pack, new Date(at(30).getTime() - 1))?.status).toBe("valid")
    expect(signer.read(vectors.offline_pack, at(30))?.status).toBe("expired")
    expect(signer.read(vectors.offline_pack, at(364))?.status).toBe("expired")
    expect(signer.read(vectors.offline_pack, at(365))).toBeNull()
  })

  test("signé par Node : mêmes échéances", () => {
    const token = signer.sign(claims, now)
    expect(signer.read(token, now)).toEqual({ status: "valid", claims })
    expect(signer.read(token, at(30))?.status).toBe("expired")
    expect(signer.read(token, at(365))).toBeNull()
  })

  test.each([undefined, null, {}, "", "a--b--c", vectors.offline_pack.slice(1)])("jeton hostile : %j", (token) => {
    expect(signer.read(token, now)).toBeNull()
  })

  test("un champ manquant ou d'un autre type : refusé", () => {
    const encryptor = messageEncryptor(keys.generateKey("offline_pack", 32))
    const good = { student_id: 1, exercise_id: 2, digest: "d", issued_at: "2026-12-28T12:00:00Z", expires_at: "2099-01-01T00:00:00Z" }
    const read = (payload: Json) => signer.read(encryptor.encrypt(payload, { purpose: "offline_pack" }), now)
    expect(read(good)?.status).toBe("valid")
    const bad: Json[] = [
      [],
      "x",
      { ...good, student_id: "1" },
      { ...good, exercise_id: null },
      { ...good, digest: 3 },
      { ...good, issued_at: "hier" },
      { ...good, expires_at: null },
    ]
    expect(bad.map(read)).toEqual(bad.map(() => null))
  })
})

test("empreintes : sessions, appareils, clé hors ligne", () => {
  const { digest, matches } = secretDigest(keys)
  expect(digest(vectors.digest.token)).toBe(vectors.digest.hex)
  expect(matches(vectors.digest.token, vectors.digest.hex)).toBe(true)
  expect(matches("autre", vectors.digest.hex)).toBe(false)
  expect(matches(vectors.digest.token, null)).toBe(false)
  expect(matches(vectors.digest.token, "é")).toBe(false)
  expect(offlineKeyFor(keys, vectors.digest.user_id)).toBe(vectors.digest.offline_key)
})

test("un secret vide ou trop court ne démarre pas", () => {
  expect(() => keyGenerator("")).toThrow(RangeError)
  expect(() => messageEncryptor(Buffer.alloc(16))).toThrow(RangeError)
})
