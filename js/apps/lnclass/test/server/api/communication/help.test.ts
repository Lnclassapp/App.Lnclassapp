import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import help from "#server/api/communication/help.routes.ts"
import { signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(help)

it("un visiteur lit l'aide sans se connecter, en page d'entrée", async () => {
  expect(await visitor().get("/api/aide")).toMatchObject({ status: 200, json: { inShell: false } })
})

it("une personne connectée la lit dans son cadre, sauf l'enseignant sans école (ADR-0063) et l'équipe sans second facteur", () =>
  inRollback(async () => {
    const inShell = async (...given: Parameters<typeof signInAs>) => (await (await signInAs(...given)).get("/api/aide")).json
    for (const role of ["student", "teacher", "school_admin", "team"] as const) expect(await inShell(role), role).toEqual({ inShell: true })
    expect(await inShell("teacher", {}, { schoolId: null })).toEqual({ inShell: false })
    expect(await inShell("team", {}, { isVerified: false })).toEqual({ inShell: false })
  })())
