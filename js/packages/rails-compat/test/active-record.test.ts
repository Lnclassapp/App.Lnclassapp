import { describe, expect, test } from "vitest"
import { activeRecordEncryption, type Opened } from "../src/index.ts"
import { vectors } from "./vectors.ts"

const { primary_key, deterministic_key, key_derivation_salt } = vectors.encryption
const secrets = { primaryKey: primary_key, deterministicKey: deterministic_key, keyDerivationSalt: key_derivation_salt }
const { randomized, deterministic } = activeRecordEncryption(secrets)
const v = vectors.active_record

describe("déterministe (cartes)", () => {
  test.each([v.card, v.accent, v.edge])("même chiffré que Rails, octet pour octet : $clear", ({ clear, stored }) => {
    expect(deterministic.decrypt(stored)).toBe(clear)
    expect(deterministic.encrypt(clear)).toBe(stored)
  })

  test("au-delà de 140 octets, refus : la recherche par égalité ne serait plus sûre", () => {
    expect(() => deterministic.encrypt("a".repeat(141))).toThrow(RangeError)
  })
})

describe("non déterministe (double facteur)", () => {
  test.each(["totp", "binary", "ascii", "long", "just_above"] as const)("lu : %s", (name) => {
    expect(randomized.decrypt(v[name].stored)).toBe(v[name].clear)
  })

  test("écrit et relu, jamais deux fois le même chiffré", () => {
    for (const text of ["", "é", "x".repeat(140), "é".repeat(5000)]) expect(randomized.decrypt(randomized.encrypt(text))).toBe(text)
    expect(randomized.encrypt("a")).not.toBe(randomized.encrypt("a"))
  })
})

describe("clés qui ont tourné", () => {
  const rotated = activeRecordEncryption({ ...secrets, primaryKey: v.rotated.passwords }).randomized
  const newOnly = activeRecordEncryption({ ...secrets, primaryKey: "nouvelle" }).randomized

  test("toutes les clés lisent, la dernière écrit", () => {
    expect([v.rotated.old, v.rotated.new, v.rotated.referenced].map(rotated.decrypt)).toEqual(["vieux", "neuf", "range"])
    expect(newOnly.decrypt(rotated.encrypt("x"))).toBe("x")
  })

  test("une référence à une clé inconnue est dite comme telle", () => {
    expect(newOnly.open(v.rotated.referenced)).toEqual({ ok: true, text: "range" })
    expect(randomized.open(v.rotated.referenced)).toEqual({ ok: false, reason: "key" })
    expect(newOnly.open(v.rotated.old)).toEqual({ ok: false, reason: "tag" })
  })
})

describe("valeurs illisibles", () => {
  type Parsed = { p: string; h: Record<string, unknown> }
  const altered = (change: (message: Parsed) => void): string => {
    const message = JSON.parse(v.totp.stored) as Parsed
    change(message)
    return JSON.stringify(message)
  }
  const refused = (reason: "format" | "key" | "tag" | "text"): Opened => ({ ok: false, reason })

  test.each([
    undefined,
    null,
    1,
    "",
    "texte en clair",
    "null",
    "[]",
    "{}",
    '{"p":"AA=="}',
    '{"p":"AA==","h":[]}',
    '{"p":1,"h":{}}',
    '{"__proto__":{"p":"","h":{}}}',
    "x".repeat(300_000),
  ])("format inconnu %#", (stored) => {
    expect(randomized.open(stored)).toEqual(refused("format"))
    expect(randomized.decrypt(stored)).toBeNull()
  })

  test("tag raccourci : refusé avant tout déchiffrement", () => {
    for (const size of [0, 4, 8, 12, 15]) {
      const stored = altered(({ h }) => {
        h.at = Buffer.from(String(h.at), "base64").subarray(0, size).toString("base64")
      })
      expect(randomized.open(stored)).toEqual(refused("format"))
    }
  })

  test("contenu, IV ou clé changés", () => {
    const other = Buffer.alloc(12).toString("base64")
    expect(randomized.open(altered((m) => Object.assign(m, { p: other })))).toEqual(refused("tag"))
    expect(randomized.open(altered(({ h }) => Object.assign(h, { iv: other })))).toEqual(refused("tag"))
    expect(deterministic.open(v.totp.stored)).toEqual(refused("tag"))
    expect(activeRecordEncryption({ ...secrets, keyDerivationSalt: "autre" }).randomized.open(v.totp.stored)).toEqual(refused("tag"))
  })

  test("en-têtes inattendus", () => {
    expect(randomized.open(altered(({ h }) => Object.assign(h, { e: Buffer.from("UTF-16LE").toString("base64") })))).toEqual(
      refused("format"),
    )
    expect(randomized.open(altered(({ h }) => Object.assign(h, { e: 1 })))).toEqual(refused("format"))
    expect(randomized.open(altered(({ h }) => Object.assign(h, { i: 1 })))).toEqual(refused("key"))
    expect(randomized.open(altered(({ h }) => Object.assign(h, { c: true })))).toEqual(refused("text"))
  })

  test("une bombe de décompression s'arrête à un mégaoctet", () => {
    expect(randomized.open(randomized.encrypt("a".repeat(1024 * 1024 + 1)))).toEqual(refused("text"))
  })
})

test("sans clé, rien ne démarre", () => {
  expect(() => activeRecordEncryption({ ...secrets, primaryKey: [] })).toThrow(RangeError)
})
