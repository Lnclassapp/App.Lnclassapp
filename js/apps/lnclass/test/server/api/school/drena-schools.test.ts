import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import drenaSchools from "#server/api/school/drena-schools.routes.ts"
import { testApp, visitor, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(drenaSchools)

const schools = (drenaPublicId: string) => visitor().get(`/api/drenas/${drenaPublicId}/schools`)

it(
  "un visiteur lit les établissements actifs de la DRENA, par nom",
  inRollback(async () => {
    const drena = await create("drenas")
    const lycee = await create("schools", { drena_id: drena.id, name: "Lycée Classique d'Abidjan" })
    const college = await create("schools", { drena_id: drena.id, name: "Collège Voltaire" })
    await create("schools", { drena_id: drena.id, name: "Lycée fermé", status: "inactive" })
    await create("schools", { name: "Lycée d'Abidjan 2" })

    const { status, json } = await schools(drena.public_id)

    expect(status).toBe(200)
    expect(json).toEqual([college, lycee].map(({ public_id, name }) => ({ public_id, name })))
  }),
)

it(
  "DRENA sans établissement actif : liste vide ; DRENA inconnue : 404",
  inRollback(async () => {
    const drena = await create("drenas")
    await create("schools", { drena_id: drena.id, status: "inactive" })
    const [empty, unknown] = [await schools(drena.public_id), await schools("drn-inconnue")]
    expect([empty.status, empty.json]).toEqual([200, []])
    expect([unknown.status, unknown.json]).toEqual([404, { error: "not_found" }])
  }),
)

it(
  "la 31e demande d'une minute reçoit 429",
  inRollback(async () => {
    const { public_id } = await create("drenas")
    for (let i = 0; i < 30; i++) expect((await schools(public_id)).status).toBe(200)
    expect((await schools(public_id)).status).toBe(429)
  }),
)
