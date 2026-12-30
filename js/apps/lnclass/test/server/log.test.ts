import { inRollback } from "@lnclass/db/testing"
import pg from "pg"
import { afterEach, describe, expect, it } from "vitest"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { captureLogs, describeError, filterParameters, log } from "#server/http/log.ts"
import { testApp, visitor, withDatabase } from "../support/index.ts"

afterEach(() => captureLogs(null))

describe("filtre des journaux", () => {
  const F = "[FILTERED]"
  it.each([
    [
      "contact et code",
      { session: { contact: "0700000000", pin: "1234", pin_confirmation: "1234", classroom: "6e A" } },
      { session: { contact: F, pin: F, pin_confirmation: F, classroom: "6e A" } },
    ],
    [
      "second facteur, récupération, invitation",
      { new_pin: "s", code: "s", otp: "s", backup_code: "s", token: "s" },
      { new_pin: F, code: F, otp: F, backup_code: F, token: F },
    ],
    [
      "clé TOTP du formulaire",
      { second_factor: { code: "123456", secret: "J", secret_uri: "otpauth://totp/x" } },
      { second_factor: { code: F, secret: F, secret_uri: F } },
    ],
    [
      "abonnement Web Push",
      { endpoint: "https://x", keys: { p256dh: "BP", auth: "a" }, author: "Awa" },
      { endpoint: F, keys: { p256dh: F, auth: F }, author: "Awa" },
    ],
    ["notes d'entretien", { step: "notes", notes: "Parent inquiet" }, { step: "notes", notes: F }],
    ["en camelCase et dans une liste", [{ pinDigest: "x", linkToken: "y", ok: 1 }], [{ pinDigest: F, linkToken: F, ok: 1 }]],
  ])("%s", (_title, given, expected) => expect(filterParameters(given)).toEqual(expected))

  it("chaque ligne est du JSON déjà filtré", () => {
    const lines: string[] = []
    captureLogs((line) => lines.push(line))
    log.info("essai", { contact: "0700000000", route: "GET /api/x" })
    log.debug("trop fin", {})
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0] ?? "")).toEqual({ at: expect.any(String), level: "info", event: "essai", contact: F, route: "GET /api/x" })
  })

  it("une erreur de la base ne recopie pas la valeur refusée", () => {
    const error = Object.assign(new pg.DatabaseError("Key (contact)=(0700000000) already exists.", 1, "error"), {
      code: "23505",
      constraint: "index_users_on_contact",
      table: "users",
    })
    expect(JSON.stringify(describeError(error))).not.toContain("0700000000")
    expect(describeError(error)).toMatchObject({ error: "database", sqlstate: "23505", constraint: "index_users_on_contact" })
    expect(describeError(new TypeError("x"))).toMatchObject({ error: "TypeError", message: "x" })
    expect(describeError("x")).toEqual({ error: "string" })
  })
  it("une erreur ne recopie ni numéro ni adresse ; sa pile ne garde que les appels", () => {
    const { message, stack } = describeError(new Error("lu :\n+225 07 00 00 00 01, awa@exemple.ci le 12 mars 2026"))
    expect(message).toBe("lu :\n[contact], [contact] le 12 mars 2026")
    expect(stack).toHaveLength(5)
    for (const line of stack as string[]) expect(line).toMatch(/^at /)
  })
})

describe("une panne d'une route web", () => {
  withDatabase()
  it(
    "le journal dit l'erreur sans le numéro ni l'adresse qu'elle cite",
    inRollback(async () => {
      await testApp((router: Router) => {
        router.get("/api/probe/leaking", open(), () => {
          throw new Error("contact refusé : 0700000001 ou awa@exemple.ci")
        })
      })
      const lines: string[] = []
      captureLogs((line) => lines.push(line))
      expect((await visitor().get("/api/probe/leaking")).status).toBe(500)
      const [entry] = lines.map((line) => JSON.parse(line)).filter(({ event }) => event === "error")
      expect(entry).toMatchObject({ error: "Error", message: "contact refusé : [contact] ou [contact]" })
      expect(lines.join()).not.toMatch(/0700000001|awa@/)
    }),
  )
})
