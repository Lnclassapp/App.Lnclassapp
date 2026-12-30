import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import studentMenus from "#server/api/classroom/student-menus.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(studentMenus)

it(
  "CA-E1 : « Mon compte » est à l'élève ; tout ce qu'il montre vient de la coque",
  inRollback(async () => {
    await expectRights("GET /api/students/menu", { visitor: 401, student: 200, teacher: 403, school_admin: 403, team: 403 })
    expect((await (await signInAs("student")).get("/api/students/menu")).json).toEqual({})
  }),
)
