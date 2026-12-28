import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import growth from "#server/api/teams/growth.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(growth)

const PATH = "/api/teams/growth"

it(
  "hors de l'équipe la page n'existe pas ; un visiteur va à la connexion",
  inRollback(() => expectRights(`GET ${PATH}`, { visitor: 401, student: 404, teacher: 404, school_admin: 404, team: 200 })),
)

it(
  "l'ancienne adresse mène au tableau de bord, avec la période équivalente",
  inRollback(async () => {
    const team = await signInAs("team")
    for (const [query, redirect] of [
      ["", "/teams/dashboard"],
      ["?period=7", "/teams/dashboard?period=7d"],
      ["?period=30", "/teams/dashboard?period=30d"],
      ["?period=90", "/teams/dashboard?period=90d"],
      [`?period=${encodeURIComponent("1; DROP TABLE users")}`, "/teams/dashboard"],
    ])
      expect((await team.get(`${PATH}${query}`)).json, query).toEqual({ redirect })
  }),
)
