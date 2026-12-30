import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import schoolHolidays from "#server/api/teams/school-holidays.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { invalid } from "./taxonomy-support.ts"

withDatabase()
testApp(schoolHolidays)

const PATH = "/api/teams/referential/holidays"
const noel = (given: Record<string, string> = {}) => ({ starts_on: "2026-12-21", ends_on: "2027-01-03", label: "Noël 2026", ...given })
const saved = () => db().selectFrom("school_holidays").select(["starts_on", "ends_on", "label"]).execute()
const backToSection = (message: string) => ({
  status: 200,
  json: { redirect: "/teams/referential#vacances", flash: { kind: "notice", message } },
})

it(
  "hors de l'équipe : 404, pas 403, et rien n'est écrit ni retiré",
  inRollback(async () => {
    const { public_id } = await create("school_holidays", noel())
    const rights = { visitor: 401, student: 404, teacher: 404, school_admin: 404, team: 200 }
    await expectRights(`POST ${PATH}`, rights, { body: noel({ starts_on: "2027-02-08", ends_on: "2027-02-14", label: "Février" }) })
    await expectRights(`DELETE ${PATH}/${public_id}`, rights)
    expect(await saved()).toEqual([noel()])
  }),
)

it(
  "l'équipe ajoute une période, puis la retire : retour à la section",
  inRollback(async () => {
    const team = await signInAs("team")
    expect(await team.post(PATH, noel())).toMatchObject(backToSection("Vacances ajoutées : Noël 2026."))
    expect(await saved()).toEqual([noel()])
    const { public_id } = await db().selectFrom("school_holidays").select("public_id").executeTakeFirstOrThrow()
    expect(await team.delete(`${PATH}/${public_id}`)).toMatchObject(backToSection("Vacances retirées : Noël 2026."))
    expect(await saved()).toEqual([])
  }),
)

it(
  "une fin avant le début, un libellé vide ou de 61 caractères sont refusés ; une période inconnue est introuvable",
  inRollback(async () => {
    const team = await signInAs("team")
    expect(await team.post(PATH, noel({ ends_on: "2026-12-20" }))).toMatchObject(
      invalid({ ends_on: ["La fin ne peut pas précéder le début."] }),
    )
    for (const label of [" ", "x".repeat(61)])
      expect(await team.post(PATH, noel({ label }))).toMatchObject({ status: 422, json: { errors: { label: [expect.any(String)] } } })
    expect(await team.post(PATH, { ...noel(), label: ["Noël"] })).toMatchObject({
      status: 422,
      json: { errors: { label: [expect.any(String)] } },
    })
    expect((await team.post(PATH, { label: ["Noël"] })).status).toBe(400)
    expect((await team.delete(`${PATH}/unknown`)).status).toBe(404)
    expect(await saved()).toEqual([])
  }),
)
