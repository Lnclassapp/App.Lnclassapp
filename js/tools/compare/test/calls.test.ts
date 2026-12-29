import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { jsonBody } from "../lib/body.ts"
import { type Answer, answerDifferences, type Call } from "../lib/compare.ts"
import { sortAccepted } from "../lib/report.ts"
import { type Route, routeOf } from "../lib/routes.ts"
import { expand } from "../lib/samples.ts"

const route = (path: string, kind: Route["kind"] = "page", method = "GET"): Route => ({ method, path, kind, lot: "x" })
const answer = (changes: Partial<Answer>): Answer => ({
  status: "ok",
  page: null,
  html: null,
  raw: null,
  messages: [],
  effects: {},
  jobs: [],
  ...changes,
})

describe("appels", () => {
  it("varie un paramètre à la fois", () => {
    const values = { "a/:x": ["1", "2"], ":y": ["m", "n"] }
    expect(expand("/a/:x/b/:y", values)).toEqual(["/a/1/b/m", "/a/2/b/m", "/a/1/b/n"])
    expect(expand("/a/:x(/:y)", values)).toEqual(["/a/1", "/a/2", "/a/1/m", "/a/2/m", "/a/1/n"])
    expect(() => expand("/z/:inconnu", values)).toThrow("aucune valeur")
  })

  it("préfère un segment fixe à un paramètre", () => {
    const routes = [route("/cours/:slug"), route("/cours/nouveau"), route("/a(/:b)/fin")]
    expect(routeOf("GET", "/cours/nouveau?x=1", routes)?.path).toBe("/cours/nouveau")
    expect(routeOf("GET", "/a/fin", routes)?.path).toBe("/a(/:b)/fin")
    expect(routeOf("POST", "/cours/thales", routes)).toBeUndefined()
  })

  it.each([
    [
      { "session[contact]": "01", "session[pin]": "2" },
      { contact: "01", pin: "2" },
    ],
    [{ "copy[answers][7][display_order][]": ["1", "0"] }, { answers: { 7: { display_order: ["1", "0"] } } }],
    [
      { "a[title]": "T", commit: "draft" },
      { a: { title: "T" }, commit: "draft" },
    ],
    [{ restart: "true" }, { restart: "true" }],
  ])("formulaire Rails %j → JSON", (form, json) => expect(jsonBody(form)).toEqual(json))
})

describe("réponses", () => {
  const names = ["Rails", "Node"] as const
  const write: Call = { route: route("/a", "write", "POST"), path: "/a", role: "student" }
  const read: Call = { route: route("/a"), path: "/a", role: "student" }

  it.each([
    ["statut", read, answer({ status: "403" }), answer({ status: "ok" }), ["statut"]],
    ["page qui contredit son API", read, answer({ status: "404" }), answer({ status: "404", page: "ok" }), ["page"]],
    ["refus que la page dit elle-même", write, answer({ status: "403", messages: ["Accès interdit."] }), answer({ status: "403" }), []],
    ["autre refus", write, answer({ status: "403", messages: ["Classe archivée."] }), answer({ status: "403" }), ["message"]],
    ["code tiré au hasard", write, answer({ messages: ["Code : ABC-123."] }), answer({ messages: ["Code : XYZ-789."] }), []],
    ["message absent", write, answer({ messages: ["Fait."] }), answer({}), ["message"]],
    [
      "erreur que Rails écrit dans la page",
      write,
      answer({ status: "422", html: "<p>PIN faux.</p>" }),
      answer({ status: "422", messages: ["PIN faux."] }),
      [],
    ],
    [
      "erreur inconnue de Rails",
      write,
      answer({ status: "422", html: "<p>PIN faux.</p>" }),
      answer({ status: "422", messages: ["Erreur."] }),
      ["message"],
    ],
    [
      "JSON, ordre des clés",
      read,
      answer({ raw: 'application/json\n{"a":1,"b":2}' }),
      answer({ raw: 'application/json\n{"b":2,"a":1}' }),
      [],
    ],
    ["fichier différent", read, answer({ raw: "image/png\nab" }), answer({ raw: "image/png\ncd" }), ["octets"]],
  ])("%s", (_, call, left, right, expected) =>
    expect(answerDifferences(call, left, right, names).map(({ kind }) => kind)).toEqual(expected),
  )

  it("un écart accepté ne couvre que sa route, sa sorte et son texte", () => {
    const rules = [{ path: "/a", kind: "texte" as const, contains: "version", reason: "voulu" }]
    const sorted = sortAccepted(
      read,
      [
        { kind: "texte", lines: ["- version 1", "- Bonjour"] },
        { kind: "liens", lines: ["- version"] },
      ],
      rules,
    )
    expect(sorted).toEqual({
      accepted: [{ kind: "texte", lines: ["- version 1"] }],
      differences: [
        { kind: "texte", lines: ["- Bonjour"] },
        { kind: "liens", lines: ["- version"] },
      ],
    })
  })
})

describe("horloge figée", () => {
  it("fige « maintenant » et lui seul", () => {
    const script =
      "const d=new Date();console.log([d.toISOString(),Date.now()===+d,new Date(0).toISOString(),d instanceof Date,new Date(2026,0,2).getDate()].join())"
    const output = execFileSync(process.execPath, [`--import=${join(import.meta.dirname, "../lib/frozen-clock.ts")}`, "-e", script], {
      env: { ...process.env, LNCLASS_FROZEN_NOW: "2026-12-16T10:30:00Z" },
      encoding: "utf8",
    })
    expect(output.trim()).toBe("2026-12-16T10:30:00.000Z,true,1970-01-01T00:00:00.000Z,true,2")
  })
})
