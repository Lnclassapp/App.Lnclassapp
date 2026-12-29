import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { SchoolSearchReply } from "#contracts/school/school-searches.ts"
import schoolSearches from "#server/api/school/school-searches.routes.ts"
import { expectRights, testApp, visitor, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(schoolSearches)

const search = (q: string, headers = {}) => visitor().get<SchoolSearchReply>(`/api/schools/search?q=${encodeURIComponent(q)}`, { headers })
const tiassale = () => create("drenas", { name: "Tiassalé" })

it(
  "un visiteur cherche ; chaque résultat dit son nom et sa DRENA, jamais un établissement fermé",
  inRollback(async () => {
    const drena_id = (await tiassale()).id
    const { public_id: publicId } = await create("schools", { drena_id, name: "Collège Notre-Dame de la Paix" })
    await create("schools", { drena_id, name: "Lycée de Tiassalé", status: "inactive" })

    const { status, json } = await search("ND paix tiassale")

    expect(status).toBe(200)
    expect(json).toEqual({ result: { rows: [{ publicId, name: "Collège Notre-Dame de la Paix", drenaName: "Tiassalé" }], more: false } })
    expect((await search("tiassale")).json.result?.rows).toHaveLength(1)
    expect((await search("korhogo")).json).toEqual({ result: { rows: [], more: false } })
  }),
)

it(
  "la recherche est ouverte à tous",
  inRollback(() =>
    expectRights("GET /api/schools/search?q=paix", { visitor: 200, student: 200, teacher: 200, school_admin: 200, team: 200 }),
  ),
)

it(
  "au-delà de 20, la réponse le dit",
  inRollback(async () => {
    const drena_id = (await tiassale()).id
    for (let i = 0; i < 21; i++) await create("schools", { drena_id, name: `Lycée moderne ${i}` })
    const { result } = (await search("lycee moderne")).json
    expect([result?.rows.length, result?.more]).toEqual([20, true])
  }),
)

it(
  "une saisie trop courte ne rend rien",
  inRollback(async () => {
    for (const path of ["?q=a", "?q=", ""]) {
      const { status, json } = await visitor().get(`/api/schools/search${path}`)
      expect([status, json], path).toEqual([200, { result: null }])
    }
  }),
)

it(
  "300 recherches par minute et par adresse ; la 301e reçoit 429, une autre connexion n'est pas freinée",
  inRollback(async () => {
    for (let i = 0; i < 300; i++) expect((await search("a")).status).toBe(200)
    expect((await search("paix")).status).toBe(429)
    expect((await search("paix", { "X-Forwarded-For": "203.0.113.2" })).status).toBe(200)
  }),
)
