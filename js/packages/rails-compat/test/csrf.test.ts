import { describe, expect, test } from "vitest"
import {
  cookieJar,
  csrfToken,
  ensureCsrfSecret,
  formCsrfToken,
  type Json,
  keyGenerator,
  newSession,
  type ProtectedRequest,
  putFlash,
  type RailsSession,
  readCsrfSecret,
  readFlash,
  readSession,
  SESSION_COOKIE,
  takeFlash,
  verifiedRequest,
  verifyCsrfToken,
  writeSession,
} from "../src/index.ts"
import { vectors } from "./vectors.ts"

const jar = cookieJar(keyGenerator(vectors.secret_key_base))
const { csrf } = vectors
const read = (raw: string): RailsSession => readSession(jar, raw) ?? newSession()
const rails = read(csrf.session)
const secret = readCsrfSecret(rails) ?? Buffer.alloc(0)
const post = { path: "/forms", method: "POST" }
const patch = { path: "/forms/%C3%A9%20a", method: "PATCH" }

describe("jetons écrits par Rails", () => {
  test("le jeton global sert partout", () => {
    expect(verifyCsrfToken(secret, csrf.meta, post)).toBe(true)
    expect(verifyCsrfToken(secret, csrf.meta, { path: "/ailleurs", method: "DELETE" })).toBe(true)
  })

  test("le jeton d'un formulaire ne sert qu'à lui : chemin et méthode", () => {
    expect(verifyCsrfToken(secret, csrf.post_form, post)).toBe(true)
    expect(verifyCsrfToken(secret, csrf.post_form, { path: "/forms/", method: "post" })).toBe(true)
    expect(verifyCsrfToken(secret, csrf.patch_form, patch)).toBe(true)
    expect(verifyCsrfToken(secret, csrf.post_form, patch)).toBe(false)
    expect(verifyCsrfToken(secret, csrf.patch_form, { ...patch, method: "DELETE" })).toBe(false)
  })

  test("le jeton d'une autre session est refusé", () => {
    expect(verifyCsrfToken(ensureCsrfSecret(newSession()).secret, csrf.meta, post)).toBe(false)
  })
})

describe("jetons écrits par Node", () => {
  test("chaque affichage donne un jeton différent, tous valables", () => {
    const tokens = Array.from({ length: 50 }, () => csrfToken(secret))
    expect(new Set(tokens).size).toBe(50)
    expect(tokens.every((token) => /^[\w-]{86}$/.test(token) && verifyCsrfToken(secret, token, post))).toBe(true)
  })

  test.each([
    ["/forms/?a=1#b", "/", "/forms"],
    ["https://exemple.test/forms", "/", "/forms"],
    ["//exemple.test/forms", "/", "/forms"],
    ["https://exemple.test", "/x", "/"],
    ["/", "/x", "/"],
    ["edit", "/forms/1", "/forms/1/edit"],
    ["./edit", "/forms/1", "/forms/1/edit"],
    ["", "/forms/1", "/forms/1"],
    ["?page=2", "/forms/1", "/forms/1"],
  ])("formulaire %j sur la page %j : valable sur %j", (action, currentPath, path) => {
    const token = formCsrfToken(secret, { action, method: "post", currentPath })
    expect(verifyCsrfToken(secret, token, { path, method: "POST" })).toBe(true)
    expect(verifyCsrfToken(secret, token, { path: `${path}x`, method: "POST" })).toBe(false)
  })

  test("le secret de la session ne se lit pas dans le jeton, et le jeton non masqué de Rails reste admis", () => {
    expect(Buffer.from(csrfToken(secret), "base64url").includes(secret)).toBe(false)
    expect(verifyCsrfToken(secret, secret.toString("base64url"), post)).toBe(true)
    const unpadded = Buffer.concat([Buffer.alloc(32), secret]) // masque nul : le secret lui-même, admis aussi par Rails
    expect(verifyCsrfToken(secret, unpadded.toString("base64url"), post)).toBe(true)
  })

  test("un bit changé, à chaque place : refusé", () => {
    const bytes = Buffer.from(csrfToken(secret), "base64url")
    for (let at = 0; at < 64; at++) {
      const forged = Buffer.from(bytes)
      forged[at] = (forged[at] ?? 0) ^ 1
      expect(verifyCsrfToken(secret, forged.toString("base64url"), post)).toBe(false)
    }
  })

  const size = (bytes: number) => Buffer.alloc(bytes).toString("base64url")
  test.each([
    undefined,
    null,
    1,
    [],
    {},
    "",
    " ",
    "é",
    "%",
    "=",
    "====",
    size(31),
    size(32),
    size(33),
    size(63),
    size(64),
    size(65),
    "A".repeat(1e6),
  ])("jeton hostile %#", (token) => {
    expect(verifyCsrfToken(secret, token, post)).toBe(false)
  })
})

describe("secret dans la session", () => {
  test("tiré une fois, puis gardé", () => {
    const first = ensureCsrfSecret({ ...newSession(), actor: "a" })
    expect(first.secret).toHaveLength(32)
    expect(first.session.actor).toBe("a")
    expect(ensureCsrfSecret(first.session)).toEqual(first)
  })

  test.each([undefined, null, 3, {}, "", "***", "AAAA", "A".repeat(500)] as (Json | undefined)[])(
    "secret illisible (%j) : aucun jeton n'est admis",
    (stored) => {
      const session = { ...newSession(), ...(stored === undefined ? {} : { _csrf_token: stored }) }
      expect(readCsrfSecret(session)).toBeNull()
      expect(ensureCsrfSecret(session).secret).toHaveLength(32)
    },
  )
})

describe("requête protégée", () => {
  const request = (changes: Partial<ProtectedRequest> = {}): ProtectedRequest => ({
    ...post,
    baseUrl: "https://exemple.test",
    origin: "https://exemple.test",
    formToken: csrfToken(secret),
    headerToken: undefined,
    ...changes,
  })

  test("champ ou en-tête : l'un des deux suffit", () => {
    expect(verifiedRequest(rails, request())).toBe(true)
    expect(verifiedRequest(rails, request({ formToken: undefined, headerToken: csrf.meta }))).toBe(true)
    expect(verifiedRequest(rails, request({ formToken: "faux", headerToken: csrf.meta }))).toBe(true)
    expect(verifiedRequest(rails, request({ formToken: undefined }))).toBe(false)
  })

  test("origine : absente admise, autre site ou « null » refusés même avec un bon jeton", () => {
    expect(verifiedRequest(rails, request({ origin: undefined }))).toBe(true)
    for (const origin of ["null", "", "http://exemple.test", "https://exemple.test:8443", "https://exemple.test.pirate.test"])
      expect(verifiedRequest(rails, request({ origin }))).toBe(false)
  })

  test("GET et HEAD passent ; toute autre méthode sans session est refusée", () => {
    expect(verifiedRequest(null, request({ method: "GET", formToken: null }))).toBe(true)
    expect(verifiedRequest(null, request({ method: "HEAD", formToken: null }))).toBe(true)
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "get"])
      expect(verifiedRequest(null, request({ method }))).toBe(false)
    expect(verifiedRequest(newSession(), request())).toBe(false)
  })
})

describe("cookie de session et flash", () => {
  test("le flash de Rails se lit, puis disparaît, et le reste demeure", () => {
    const { flash, session } = takeFlash(read(csrf.session_with_flash))
    expect([...flash]).toEqual([["notice", csrf.notice]])
    expect(session).toEqual(rails)
    expect(readFlash(session).size).toBe(0)
  })

  test("le flash de Node a la forme de Rails, et remplace le précédent", () => {
    const session = putFlash(putFlash(rails, { alert: "vieux" }), { notice: "Fait" })
    expect(session.flash).toEqual({ discard: [], flashes: { notice: "Fait" } })
    expect([...readFlash(read(writeSession(jar, session)))]).toEqual([["notice", "Fait"]])
    expect(putFlash(session, {})).toEqual(rails)
  })

  test("un message marqué « discard » ne s'affiche plus", () => {
    expect([...readFlash({ ...rails, flash: { discard: ["a"], flashes: { a: 1, b: 2 } } })]).toEqual([["b", 2]])
  })

  test.each([null, 3, "x", [], {}, { flashes: null }, { flashes: [] }, { discard: {}, flashes: {} }] as Json[])(
    "flash mal formé : %j",
    (flash) => {
      expect(readFlash({ ...rails, flash }).size).toBe(0)
    },
  )

  test("une clé du prototype n'est pas un message", () => {
    const flash = readFlash({ ...rails, flash: JSON.parse('{"flashes":{"__proto__":"a","notice":"b"}}') as Json })
    expect([flash.get("constructor"), flash.get("toString"), flash.get("notice")]).toEqual([undefined, undefined, "b"])
  })

  test("une session sans identifiant de Rails est refusée", () => {
    const write = (value: Json) => jar.writeEncrypted(SESSION_COOKIE, value)
    for (const value of [null, [], "x", {}, { session_id: 1 }, { session_id: "court" }]) expect(readSession(jar, write(value))).toBeNull()
    expect(readSession(jar, undefined)).toBeNull()
    expect(newSession().session_id).not.toBe(newSession().session_id)
  })
})
