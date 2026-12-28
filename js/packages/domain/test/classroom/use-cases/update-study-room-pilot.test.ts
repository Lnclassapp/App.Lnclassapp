import { beforeEach, expect, it } from "vitest"
import { ManageStudyRoomPilotPolicy } from "../../../src/classroom/policies/manage-study-room-pilot-policy.ts"
import { UpdateStudyRoomPilot } from "../../../src/classroom/use-cases/update-study-room-pilot.ts"
import { success } from "../../../src/shared/result.ts"
import { actor, codeOf, unwrap } from "../fakes.ts"

const ADMIN = actor({ userId: 7, role: "team", teamRole: "admin" })

let writes: unknown[]
beforeEach(() => {
  writes = []
})
const update = (by: typeof ADMIN | null, scope: string | null, enabled: boolean | null) =>
  new UpdateStudyRoomPilot({
    targets: {
      async set(input) {
        writes.push(input)
        return success()
      },
    },
    policy: new ManageStudyRoomPilotPolicy(),
  }).call({ actor: by, scope, key: "3eme", enabled })

it("un admin de l'équipe ouvre ou ferme un niveau ou une classe", async () => {
  unwrap(await update(ADMIN, "level", true))
  unwrap(await update(ADMIN, "classroom", false))
  expect(writes).toEqual([
    { scope: "level", key: "3eme", enabled: true, actorId: 7 },
    { scope: "classroom", key: "3eme", enabled: false, actorId: 7 },
  ])
})

it("refus : hors des admins d'abord, puis portée ou valeur invalide ; rien n'est écrit", async () => {
  const content = actor({ userId: 8, role: "team", teamRole: "content" })
  for (const by of [content, null]) expect(codeOf(await update(by, "inconnue", true))).toBe("forbidden")
  for (const scope of ["school", null]) expect(codeOf(await update(ADMIN, scope, true))).toBe("invalid")
  expect(codeOf(await update(ADMIN, "level", null))).toBe("invalid")
  expect(writes).toEqual([])
})
