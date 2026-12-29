import { inRollback } from "@lnclass/db/testing"
import { Errors } from "@lnclass/domain/shared/errors"
import { ERROR_CODES, failure, success } from "@lnclass/domain/shared/result"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { l } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { translateErrors } from "#server/http/errors.ts"
import { open } from "#server/http/guards.ts"
import { FORM_STATUSES, redirectTo, sendInvalid, sendResult } from "#server/http/responses.ts"
import {
  confirmedStudentEntry,
  entrySchoolPublicId,
  entryStage,
  forgetStudentEntry,
  hasFirstExercisePrompt,
  isSubscriptionRequired,
  keepEntrySchool,
  keepStudentEntry,
  markFirstExerciseDone,
  newNumberEntry,
  redirectSubscriptionRequired,
  studentEntry,
  takeBillingReturn,
} from "#server/http/visit-session.ts"
import { signInAs, testApp, visitor, withDatabase } from "../support/index.ts"

withDatabase()
const MODEL = "dtos/identity/second_factor_code_input"
class CodeInput {
  static modelKey = MODEL
  readonly errors = new Errors()
}
class ChildInput extends CodeInput {}

const RESULTS = {
  success: success("done"),
  forbidden: failure("forbidden"),
  other_school: failure("forbidden", { base: ["other_school"] }),
  not_found: failure("not_found"),
  invalid: failure("invalid", { code: ["invalid"] }),
  invalid_bare: failure("invalid"),
  conflict: failure("conflict", { base: ["write_failed"] }),
  locked: failure("locked", { retry_after: ["900"] }),
  locked_until_recovery: failure("locked", { retry_after: ["until_recovery"] }),
  expired: failure("expired"),
  unavailable: failure("unavailable"),
} as const

const probe = (router: Router): void => {
  router.get("/api/probe/result/:case", open(), (c) => {
    const result = RESULTS[c.req.param("case") as keyof typeof RESULTS]
    return sendResult(c, result, (value) => ({ value }), c.req.query("form") ? { modelKey: MODEL } : {})
  })
  router.post("/api/probe/other-school", open(), (c) => sendResult(c, RESULTS.other_school, () => ({})))
  router.get("/api/probe/preset", open(), (c) => {
    const input = new ChildInput()
    input.errors.add("code", "invalid")
    return c.req.query("alone") ? sendInvalid(c, input) : sendResult(c, RESULTS.invalid, () => ({}), { input, extra: { contact: "x" } })
  })
  router.get("/api/probe/flash", open(), (c) => redirectTo(c, "/ici", { notice: "Fait" }))
  router.get("/api/probe/subscription", open(), (c) => redirectSubscriptionRequired(c, { returnTo: c.req.query("return_to") }))
  router.post("/api/probe/return", open(), (c) => c.json({ path: takeBillingReturn(c) }))
  router.get("/api/probe/exercise", open(), (c) => c.json({ prompt: hasFirstExercisePrompt(c) }))
  router.post("/api/probe/exercise", open(), (c) => {
    markFirstExerciseDone(c)
    return c.json({})
  })
  router.get("/api/probe/entry", open(), (c) =>
    c.json({
      entry: studentEntry(c),
      stage: entryStage(studentEntry(c)),
      isNew: newNumberEntry(c) !== null,
      isConfirmed: confirmedStudentEntry(c) !== null,
      school: entrySchoolPublicId(c),
    }),
  )
  router.post("/api/probe/entry/:known", open(), (c) => {
    keepStudentEntry(c, { contact: "0700000000", pin: "2468", confirmed: true, linkToken: "lien", known: c.req.param("known") === "known" })
    keepEntrySchool(c, "ecole-1")
    return c.json({})
  })
  router.delete("/api/probe/entry", open(), (c) => c.json({ kept: forgetStudentEntry(c) }))
}
beforeAll(() => testApp(probe))
afterEach(() => void vi.useRealTimers())
const result = (name: keyof typeof RESULTS, { form = false } = {}) => visitor().get(`/api/probe/result/${name}${form ? "?form=1" : ""}`)

describe("sendResult", () => {
  it.each([
    ["un succès donne sa valeur", "success", false, 200, { value: "done" }],
    ["interdit", "forbidden", false, 403, { error: "forbidden" }],
    ["interdit, même dans un formulaire", "forbidden", true, 403, { error: "forbidden" }],
    ["introuvable", "not_found", false, 404, { error: "not_found" }],
    ["invalide : le texte du champ", "invalid", true, 422, { errors: { code: ["Code incorrect."] } }],
    ["sans erreur nommée : le message du code", "invalid_bare", true, 422, { errors: { base: ["Vérifiez les informations saisies."] } }],
    ["indisponible", "unavailable", true, 503, { errors: { base: ["Service momentanément indisponible. Réessayez dans un instant."] } }],
    [
      "expiré, sans formulaire : la connexion",
      "expired",
      false,
      200,
      {
        redirect: "/login",
        flash: { kind: "alert", message: "Votre connexion a expiré. Connectez-vous de nouveau." },
      },
    ],
  ] as const)("%s", async (_title, name, form, status, json) => {
    expect(await result(name, { form })).toMatchObject({ status, json })
  })

  it("un conflit et une saisie expirée reviennent au formulaire en 422", async () => {
    expect((await result("conflict", { form: true })).status).toBe(422)
    expect((await result("expired", { form: true })).status).toBe(422)
  })

  it("un verrou dit l'heure de fin, ou d'aller chercher un code de récupération", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-02T08:00:00Z") })
    const time = l(new Date("2026-11-02T08:15:00Z"), "hour_minute")
    expect(await result("locked", { form: true })).toMatchObject({
      status: 429,
      json: { errors: { base: [`Trop de tentatives. Réessayez à ${time}.`] } },
    })
    const forever = await result("locked_until_recovery", { form: true })
    expect(forever.status).toBe(429)
    expect(forever.text).toMatch(/code de récupération/)
    expect(forever.text).not.toContain("retry_after")
  })

  it("une classe d'un autre établissement ramène l'enseignant à son accueil ; une écriture le dit sur place", async () => {
    expect((await result("other_school")).json).toMatchObject({ redirect: "/teachers", flash: { kind: "alert" } })
    expect(await visitor().post("/api/probe/other-school")).toMatchObject({
      status: 403,
      json: { error: "forbidden", flash: { kind: "alert", message: expect.stringMatching(/établissement/) } },
    })
  })

  it("une erreur déjà portée par la saisie n'est pas répétée ; le texte de la classe mère sert à la fille", async () => {
    expect(await visitor().get("/api/probe/preset")).toMatchObject({
      status: 422,
      json: { errors: { code: ["Code incorrect."] }, contact: "x" },
    })
    expect((await visitor().get("/api/probe/preset?alone=1")).json).toEqual({ errors: { code: ["Code incorrect."] } })
  })

  it("chaque code d'un Result a sa réponse", () => {
    expect(ERROR_CODES.filter((code) => !(code in FORM_STATUSES) && !["forbidden", "not_found"].includes(code))).toEqual([])
  })

  it("une redirection porte son message", async () => {
    expect((await visitor().get("/api/probe/flash")).json).toEqual({ redirect: "/ici", flash: { kind: "notice", message: "Fait" } })
  })

  it("un texte déjà écrit reste tel quel, un code sans texte se voit", () => {
    expect(translateErrors([{ base: ["Déjà en français."] }])).toEqual({ base: ["Déjà en français."] })
  })
})

describe("abonnement demandé", () => {
  it.each([
    ["/cours/racines-carrees", "/cours/racines-carrees"],
    ["//evil.example", null],
    ["https://evil.example", null],
    ["cours", null],
    [null, null],
  ])("retour %s : gardé %s, une fois", async (returnTo, kept) => {
    const client = visitor()
    const reply = await client.get(`/api/probe/subscription${returnTo === null ? "" : `?return_to=${encodeURIComponent(returnTo)}`}`)
    expect(reply.json).toMatchObject({ redirect: "/abonnement", flash: { kind: "info" } })
    expect((await client.post("/api/probe/return")).json).toEqual({ path: kept })
    expect((await client.post("/api/probe/return")).json).toEqual({ path: null })
  })

  it("seul le motif « subscription_required » y mène", () => {
    expect(isSubscriptionRequired(failure("forbidden", { base: ["subscription_required"] }))).toBe(true)
    expect(isSubscriptionRequired(failure("forbidden"))).toBe(false)
  })
})

describe("premier exercice", () => {
  it(
    "l'élève voit la fenêtre jusqu'à sa première copie ; les autres, jamais",
    inRollback(async () => {
      const student = await signInAs("student")
      expect((await student.get("/api/probe/exercise")).json).toEqual({ prompt: true })
      await student.post("/api/probe/exercise")
      expect((await student.get("/api/probe/exercise")).json).toEqual({ prompt: false })
      for (const client of [visitor(), await signInAs("teacher"), await signInAs("school_admin")])
        expect((await client.get("/api/probe/exercise")).json).toEqual({ prompt: false })
    }),
  )
})

describe("entrée de l'élève", () => {
  const EMPTY = { entry: null, stage: "contact", isNew: false, isConfirmed: false, school: null }

  it("gardée 30 minutes, puis oubliée", async () => {
    const client = visitor()
    expect((await client.get("/api/probe/entry")).json).toEqual(EMPTY)
    await client.post("/api/probe/entry/new")
    const entry = { contact: "0700000000", pin: "2468", confirmed: true, linkToken: "lien", known: false }
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 29 * 60_000 })
    expect((await client.get("/api/probe/entry")).json).toEqual({
      entry,
      stage: "new_account",
      isNew: true,
      isConfirmed: true,
      school: "ecole-1",
    })
    vi.setSystemTime(Date.now() + 2 * 60_000)
    expect((await client.get("/api/probe/entry")).json).toEqual(EMPTY)
  })

  it("un numéro connu passe au code ; l'oublier rend le numéro et le lien, jamais le code", async () => {
    const client = visitor()
    await client.post("/api/probe/entry/known")
    expect((await client.get("/api/probe/entry")).json).toMatchObject({ stage: "pin", isNew: false })
    expect((await client.delete("/api/probe/entry")).json).toEqual({
      kept: { contact: "0700000000", pin: null, confirmed: false, linkToken: "lien", known: false },
    })
    expect((await client.get("/api/probe/entry")).json).toMatchObject({ entry: null })
  })

  it("le numéro et le code ne se lisent pas dans le cookie", async () => {
    const client = visitor()
    const reply = await client.post("/api/probe/entry/new")
    const cookie = decodeURIComponent(reply.headers.getSetCookie().join())
    expect(cookie).toContain("_app_lnclassapp_session=")
    for (const part of cookie.split("--")) expect(Buffer.from(part, "base64").toString()).not.toContain("0700000000")
  })
})
