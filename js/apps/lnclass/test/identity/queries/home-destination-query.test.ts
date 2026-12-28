import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { HomeDestinationQuery } from "#server/infrastructure/identity/queries/home-destination-query.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { classroom, defined, leaveClassrooms, person, pupilOf, student, teach, teacher, withDatabase } from "./support.ts"

withDatabase()
const query = new HomeDestinationQuery()

async function arrival({ id: userId }: { id: number }) {
  const actor = defined(await new UserRepository().actorFor({ userId }))
  return [await query.call({ actor }), await query.isEnrolled({ actor })]
}

describe("HomeDestinationQuery", () => {
  it(
    "un élève va à son accueil ; inscrit seulement avec une classe principale active (IL-14)",
    inRollback(async () => {
      const left = await pupilOf(await classroom())
      await leaveClassrooms(left)

      expect(await arrival(await pupilOf(await classroom()))).toEqual(["student_home", true])
      expect(await arrival(await student())).toEqual(["student_home", false])
      expect(await arrival(await pupilOf(await classroom({ status: "archived" })))).toEqual(["student_home", false])
      expect(await arrival(left)).toEqual(["student_home", false])
    }),
  )

  it(
    "un enseignant va à son accueil, avec ou sans déclaration finie, avec ou sans classe",
    inRollback(async () => {
      const teaching = await teacher()
      await teach(teaching, await classroom())
      for (const user of [await teacher(), await teacher({ onboarded: false }), teaching])
        expect(await arrival(user)).toEqual(["teacher_home", false])
    }),
  )

  it(
    "un enseignant sans établissement principal attend",
    inRollback(async () => {
      const waiting = await teacher()
      await db().deleteFrom("teacher_schools").where("teacher_id", "=", waiting.id).execute()
      expect(await arrival(waiting)).toEqual(["pending_account", false])
    }),
  )

  it(
    "l'équipe va à son espace, la direction sans établissement attend",
    inRollback(async () => {
      expect(await arrival(await person("team"))).toEqual(["team_home", false])
      expect(await arrival(await person("school_admin"))).toEqual(["pending_account", false])
    }),
  )
})
