// Deux messages au même instant. Hors d'inRollback : le verrou de la salle ne se voit qu'entre deux vraies transactions.
import { expect, it } from "vitest"
import { race } from "../../../crm/repositories/support.ts"
import { testApp, withDatabase } from "../../../support/index.ts"
import { activity, activityRoutes, allPosts, expectFeedback, recreOf, say, withQueue } from "./study-room-activity-support.ts"

withDatabase()
testApp(activityRoutes)
withQueue()

it.each(["classe", "privees"])("%s : un message envoyé deux fois à la fois ne paraît qu'une fois", async (kind) => {
  const { classroom, room, student } = await activity()
  const path = recreOf(kind, kind === "classe" ? classroom : room)
  const before = (await allPosts()).length
  const [first, second] = await race(
    () => say(student, path, "Bonjour"),
    () => say(student, path, "Bonjour"),
  )
  expectFeedback(first, path, "saved")
  expectFeedback(second, path, "slow")
  expect(await allPosts()).toHaveLength(before + 1)
})
