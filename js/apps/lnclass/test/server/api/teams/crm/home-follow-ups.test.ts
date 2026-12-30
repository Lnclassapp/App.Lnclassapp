import { create, inRollback } from "@lnclass/db/testing"
import { addDays, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { expect, it } from "vitest"
import homeFollowUps from "#server/api/teams/crm/home-follow-ups.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../../support/index.ts"
import { teamOnly } from "../taxonomy-support.ts"

withDatabase()
testApp(homeFollowUps)

const PATH = "/api/teams/home-follow-ups"

async function overdueSchool(owner: { id: number }, name: string) {
  const school = await create("schools", { name })
  await create("crm_accounts", { school_id: school.id, owner_id: owner.id })
  const due_on = addDays(toCalendarDate(new Date()), -1)
  await create("crm_follow_ups", { school_id: school.id, assignee_id: owner.id, created_by_id: owner.id, due_on, status: "open" })
}

it(
  "réservé à admin et field",
  inRollback(async () => {
    await expectRights(`GET ${PATH}`, teamOnly(200))
    expect((await (await signInAs("team", { team_role: "field" })).get(PATH)).status).toBe(200)
    expect((await (await signInAs("team", { team_role: "content" })).get(PATH)).status).toBe(403)
  }),
)

it(
  "mes écoles seulement : le nombre, trois au plus avec leur première raison ; aucune : zéro",
  inRollback(async () => {
    const field = await signInAs("team", { team_role: "field" })
    expect((await field.get(PATH)).json).toEqual({ count: 0, rows: [] })
    await overdueSchool(await create("users", { role: "team", team_role: "admin" }), "Lycée Trois")
    await overdueSchool(field.user, "Lycée Un")
    await overdueSchool(field.user, "Lycée Deux")
    expect((await field.get(PATH)).json).toEqual({
      count: 2,
      rows: [
        { schoolName: "Lycée Deux", reason: "overdue" },
        { schoolName: "Lycée Un", reason: "overdue" },
      ],
    })
    for (const name of ["Lycée Quatre", "Lycée Cinq"]) await overdueSchool(field.user, name)
    expect((await field.get(PATH)).json).toMatchObject({ count: 4, rows: { length: 3 } })
  }),
)
