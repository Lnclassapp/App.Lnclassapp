import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { bodyDifferences, jsonBody, readBody } from "../lib/body.ts"
import {
  type Action,
  type Answer,
  actionsOf,
  answerDifferences,
  answerOf,
  type Call,
  errorSentences,
  isFullPage,
  type Side,
} from "../lib/compare.ts"
import { type Case, isBothBroken, isFailed, markdown, sortAccepted } from "../lib/report.ts"
import { encoded } from "../lib/request.ts"
import { knownRole } from "../lib/roles.ts"
import { type Route, routeOf } from "../lib/routes.ts"
import { expand, samplesFrom } from "../lib/samples.ts"

const route = (path: string, kind: Route["kind"] = "page", method = "GET"): Route => ({ method, path, kind, lot: "x" })
const answer = (changes: Partial<Answer>): Answer => ({
  status: "ok",
  page: null,
  html: null,
  raw: null,
  body: null,
  messages: [],
  effects: {},
  jobs: [],
  ...changes,
})

describe("appels", () => {
  it("donne les paramètres d'une adresse à la lecture, jamais à l'écriture", async () => {
    const samples = await samplesFrom({ query: async () => [] })
    expect(samples("GET", "/salle-de-revision/rejoindre")).toContain("/salle-de-revision/rejoindre?code=e1e1000000000001")
    expect(samples("POST", "/salle-de-revision/rejoindre")).toEqual(["/salle-de-revision/rejoindre"])
  })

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
    // Un groupe de réponses garde son nom, même seul dans le formulaire.
    [{ "marks[1]": "2", "marks[2]": "0" }, { marks: { 1: "2", 2: "0" } }],
    [{ "answers[0][blanks][0]": "x" }, { answers: { 0: { blanks: { 0: "x" } } } }],
  ])("formulaire Rails %j → JSON", (form, json) => expect(jsonBody(form)).toEqual(json))

  it("refuse un rôle inconnu, même si l'on n'en demande qu'un autre", () => {
    const action = { name: "ouvrir", role: "studnet", method: "POST", path: "/a" } as unknown as Action
    expect(() => actionsOf([action], ["student"])).toThrow("action « ouvrir » : rôle inconnu « studnet »")
    expect(() => knownRole("toString", "--role")).toThrow("--role : rôle inconnu")
    expect(actionsOf([{ ...action, role: "teacher" }], ["student"])).toEqual([])
  })

  it("n'encode que ce qui doit l'être dans une adresse", () => {
    expect(encoded("/a/%ff")).toBe("/a/%ff")
    expect(encoded("/a?q=é b&x=%C3%A9")).toBe("/a?q=%C3%A9%20b&x=%C3%A9")
  })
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
    ["panne d'un appel, des deux côtés", read, answer({ status: "panne : x" }), answer({ status: "panne : x" }), ["statut"]],
    [
      "erreur de champ que Node ne dit pas",
      write,
      answer({ status: "422", html: `<p id="title_error">Titre vide. et Titre court.</p><div role="alert">Date passée.</div>` }),
      answer({ status: "422", messages: ["Titre vide.", "Titre court."] }),
      ["message"],
    ],
    [
      "deux erreurs de champ en une phrase",
      write,
      answer({ status: "422", html: `<p id="title_error">Titre vide. et Titre court.</p><p id="pin-error" class="hidden">Caché.</p>` }),
      answer({ status: "422", messages: ["Titre vide.", "Titre court."] }),
      [],
    ],
    [
      "erreur que l'écran Node écrit d'après la réponse",
      write,
      answer({ status: "422", html: `<div role="alert">Question 1 : Trop long. Question 2 : Trop long.</div>` }),
      answer({ status: "422", sentences: errorSentences({ errors: { 1: ["Trop long."], 2: ["Trop long."] } }) }),
      [],
    ],
    [
      "erreur mise sous une autre question",
      write,
      answer({ status: "422", html: `<div role="alert">Question 2 : Trop long.</div><p id="question-2-error">Trop long.</p>` }),
      answer({ status: "422", messages: ["Trop long."], sentences: errorSentences({ errors: { 3: ["Trop long."] } }) }),
      ["message"],
    ],
    ["corps JSON", write, answer({ body: { status: "saved" } }), answer({ body: { status: "refused" } }), ["corps"]],
    ["corps JSON que Rails n'a pas", write, answer({}), answer({ body: { redirect: "/a" } }), []],
    ["fichier différent", read, answer({ raw: "image/png\nab" }), answer({ raw: "image/png\ncd" }), ["octets"]],
  ])("%s", (_, call, left, right, expected) =>
    expect(answerDifferences(call, left, right, names).map(({ kind }) => kind)).toEqual(expected),
  )

  it("compare du corps JSON ce que Rails envoie et que le client lit", () => {
    const lines = (left: string, right: string): string[] => bodyDifferences(readBody(left), readBody(right), names)
    const signed = (letter: string): string => `"${letter.repeat(30)}--${letter.repeat(40)}"`
    expect(lines(`{"id":7,"errors":{"a":["x"]}}`, "null")).toEqual([])
    expect(lines(`{"url":"http://localhost:4190/a","sgid":${signed("a")}}`, `{"url":"/a","sgid":${signed("b")},"plus":1}`)).toEqual([])
    expect(
      lines(`{"public_id":"aaaaaaaaaaaaaa","at":"2026-12-16T10:30:00Z"}`, `{"public_id":"bbbbbbbbbbbbbb","at":"2026-12-16T10:30:02Z"}`),
    ).toEqual([])
    expect(lines(`{"results":[{"status":"saved","percent":50}]}`, `{"results":[{"status":"saved"}]}`)).toEqual([
      "corps.results[0].percent : absent de Node",
    ])
    expect(lines(`{"error":"trop_lourd"}`, `{"error":"illisible"}`)).toEqual([`corps.error : Rails "trop_lourd", Node "illisible"`])
    expect(lines(`{"list":[1,2]}`, `{"list":[1]}`)).toEqual(["corps.list : Rails [1,2], Node [1]"])
  })

  it("lit dans une réponse les phrases que l'écran en tire", () => {
    expect(errorSentences({ code: "archived", resumeAt: null, lines: [] })).toEqual(["Cet exercice n'existe plus."])
    expect(errorSentences({ code: "invalid_copy", lines: ["Question a : coche 1 réponses."] })).toEqual(["Question a : coche 1 réponses."])
    expect(errorSentences({ inviteInvalid: true, errors: {} })).toEqual(["Ce lien n'est plus valable. Choisissez votre établissement."])
    expect(errorSentences({ inviteInvalid: false, errors: {} })).toEqual([])
  })

  it("un appel qui casse se note, la base est remise, et le suivant continue", async () => {
    const restored: string[][] = []
    const copy = { touched: async () => ["users"], restore: async (tables: string[]) => void restored.push(tables) }
    const side = (error: Error): Side => ({ name: "Node", port: 1, copy, ask: () => Promise.reject(error) }) as unknown as Side
    expect((await answerOf(side(new Error("adresse illisible")), read)).status).toBe("panne : adresse illisible")
    expect(restored).toEqual([["users"]])
    await expect(answerOf(side(Object.assign(new Error("arrêtée"), { code: "ECONNREFUSED" })), read)).rejects.toThrow("arrêtée")
  })

  it("photographie toute page entière, un refus aussi", () => {
    const page = answer({ status: "404", html: "<!DOCTYPE html><html></html>" })
    const raw: Call = { ...read, route: route("/a", "raw") }
    expect(isFullPage(raw, page, answer({ status: "404" }))).toBe(true)
    expect(isFullPage(read, answer({}), answer({}))).toBe(true)
    expect(isFullPage(raw, answer({ html: "<turbo-frame></turbo-frame>" }), answer({}))).toBe(false)
    expect(isFullPage(raw, page, answer({ status: "ok" }))).toBe(false)
    expect(isFullPage(raw, { ...page, status: "500" }, answer({ status: "500" }))).toBe(false)
    expect(isFullPage(write, page, page)).toBe(false)
    expect(isFullPage({ ...read, route: route("/a", "json") }, page, page)).toBe(false)
  })

  it("compte à part une panne des deux côtés", () => {
    const both = { lot: "x", method: "GET", route: "/a", path: "/a/1", role: "student", left: "500", right: "500" }
    const entry: Case = { ...both, accepted: [], differences: [], jobs: [[], []], screens: [] }
    expect([isBothBroken(entry), isFailed(entry), isBothBroken({ ...entry, right: "404" })]).toEqual([true, false, false])
    const report = markdown([entry, { ...entry, left: "ok", right: "ok" }], names)
    expect(report).toContain("1 / 2 appels identiques")
    expect(report).toContain("1 appels en 500 des deux côtés")
    expect(report).toContain("- GET `/a/1` · student")
  })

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

  it("un écart accepté pour une saisie n'en couvre aucune autre", () => {
    const differences = [{ kind: "statut" as const, lines: ["Rails → /a, Node 422"] }]
    const rules = [{ path: "/a", kind: "statut" as const, action: "date devinée", reason: "voulu" }]
    const left = (action?: string) => sortAccepted({ ...read, ...(action && { action }) }, differences, rules).differences
    expect(left("date devinée")).toEqual([])
    expect(left("date juste")).toEqual(differences)
    expect(left()).toEqual(differences)
  })

  it("un écart accepté pour plusieurs saisies les couvre toutes, et l'envoi sans saisie seulement s'il est nommé", () => {
    const differences = [{ kind: "statut" as const, lines: ["Rails 403, Node 422"] }]
    const left = (aimed: readonly (string | null)[], action?: string) =>
      sortAccepted({ ...read, ...(action && { action }) }, differences, [{ path: "/a", kind: "statut", action: aimed, reason: "voulu" }])
        .differences
    expect([left(["inconnu", "vide"], "inconnu"), left(["inconnu", "vide"], "vide"), left([null])]).toEqual([[], [], []])
    expect([left(["inconnu", "vide"]), left([null], "vide")]).toEqual([differences, differences])
  })

  it("un déplacement accepté exige ses deux moitiés, et la ligne entière", () => {
    const moved = [
      { path: "/a", kind: "texte" as const, line: "- Bronze", with: "+ Bronze", reason: "voulu" },
      { path: "/a", kind: "texte" as const, line: "+ Bronze", with: "- Bronze", reason: "voulu" },
    ]
    const left = (...lines: string[]) => sortAccepted(read, [{ kind: "texte", lines }], moved).differences.flatMap((entry) => entry.lines)
    expect(left("- Bronze", "+ Bronze")).toEqual([])
    expect(left("- Bronze")).toEqual(["- Bronze"])
    expect(left("+ Bronze")).toEqual(["+ Bronze"])
    expect(left("- Bronze", "+ Bronze", "- Bronze Médaille Bronze")).toEqual(["- Bronze Médaille Bronze"])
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
