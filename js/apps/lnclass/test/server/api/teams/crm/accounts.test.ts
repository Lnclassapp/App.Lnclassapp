import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import accounts from "#server/api/teams/crm/accounts.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../../support/index.ts"
import { teamOnly } from "../taxonomy-support.ts"

withDatabase()
testApp(accounts)

it(
  "CA-01, CA-02 : le bloc « Suivi » est réservé à admin et field ; une école inconnue : 404",
  inRollback(async () => {
    const { public_id } = await create("schools")
    const path = `/api/teams/schools/${public_id}/follow-up` as const
    await expectRights(`GET ${path}`, teamOnly(200))
    const field = await signInAs("team", { team_role: "field" })
    expect((await field.get(path)).json).toEqual({ schoolPublicId: public_id })
    expect((await field.get("/api/teams/schools/unknown-public/follow-up")).status).toBe(404)
    expect((await (await signInAs("team", { team_role: "content" })).get(path)).status).toBe(403)
  }),
)
