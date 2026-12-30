import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, beforeAll, beforeEach, expect, it, type MockInstance, vi } from "vitest"
import routes from "#server/api/classroom/assignments.routes.ts"
import { configure } from "#server/config.ts"
import { captureLogs } from "#server/http/log.ts"
import { WebPushGateway } from "#server/infrastructure/communication/gateways/web-push-gateway.ts"
import deliverPushNotifications from "#server/jobs/communication/deliver-push-notifications.job.ts"
import { subscribe } from "../../communication/queries/push-candidates/support.ts"
import { teamMember } from "../../communication/repositories/support.ts"
import { clientFor, config, testApp, withDatabase } from "../../support/index.ts"
import { assigned, clock, studentOf, teaching } from "../api/classroom/assigning-support.ts"

let gateway: MockInstance<WebPushGateway["deliver"]>
let logs: { event?: string }[]

withDatabase()
beforeAll(() => testApp(routes))
beforeEach(() => {
  clock()
  gateway = vi.spyOn(WebPushGateway.prototype, "deliver").mockResolvedValue("delivered")
  logs = []
  captureLogs((line) => logs.push(JSON.parse(line)))
  configure({ ...config(), push: { ...config().push, deliveryEnabled: true } })
})
afterEach(() => {
  captureLogs(null)
  configure(null)
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const pass = () => deliverPushNotifications.perform({})
const sent = () => gateway.mock.calls.map(([{ message }]) => message.body)
const passAt = async (time: string) => {
  clock(time)
  await pass()
}

/** Une classe, son enseignant, une élève abonnée ; `assign` passe par la route de l'enseignant, à l'heure donnée. */
async function setup({ isTicked = true } = {}) {
  await db().deleteFrom("push_motive_settings").execute()
  if (isTicked)
    await create("push_motive_settings", {
      motive: "assignment_new",
      automatic: true,
      updated_by_id: (await teamMember()).id,
      updated_at: new Date(),
    })
  const given = await teaching()
  const awa = await studentOf(given.classroom, "Awa", "Koné")
  await subscribe(awa.id)
  const client = async () => clientFor(given.teacher)
  const assign = async (title: string, time = "2026-10-05T10:00:00Z") => {
    const exercise = await given.newExercise(title)
    clock(time)
    const { status } = await (await client()).post(`/api/classrooms/${given.classroom.public_id}/assignments`, {
      assignable_type: "Exercise",
      assignable_key: exercise.public_id,
      weekdays: ["1", "4"],
    })
    expect(status).toBe(200)
    const row = (await assigned()).at(-1)
    if (!row) throw new Error("assignation attendue")
    return row
  }
  const archive = async (publicId: string) =>
    (await client()).patch(`/api/assignments/${publicId}/archive`, { classroom_public_id: given.classroom.public_id })
  return { ...given, awa, assign, archive }
}

it(
  "un professeur assigne un exercice : l'élève de la classe reçoit la notification, une seule fois, avec le lien du devoir",
  inRollback(async () => {
    const { awa, assign, newClassroom } = await setup()
    await subscribe((await studentOf(await newClassroom({ name: "6ème 2" }), "Ali", "Traoré")).id)
    const { public_id, batch_public_id } = await assign("Méiose")

    expect(await pass()).toEqual({ delivered: 1 })
    expect(sent()).toEqual(["Ton prof de SVT t'a donné 1 exercice."])
    const [call] = gateway.mock.calls
    expect(call?.[0].subscription.userId).toBe(awa.id)
    expect(call?.[0].message.url).toContain(`#devoir-${(batch_public_id ?? public_id).toLowerCase()}`)
    expect(await pass()).toEqual({})
    expect(gateway).toHaveBeenCalledTimes(1)
  }),
)

it(
  "motif décoché : rien ne part, rien n'est noté",
  inRollback(async () => {
    const { assign } = await setup({ isTicked: false })
    await assign("Méiose")
    expect(await pass()).toEqual({})
    expect(gateway).not.toHaveBeenCalled()
    expect(await db().selectFrom("push_deliveries").select("id").execute()).toEqual([])
  }),
)

it(
  "la journée d'une élève : trois notifications au plus, les suivantes groupées, le reste le lendemain à 6 h, rien deux fois",
  inRollback(async () => {
    const { assign } = await setup()
    await assign("Un", "2026-10-05T07:00:00Z")
    await passAt("2026-10-05T07:15:00Z")
    expect(sent()).toHaveLength(1)

    await assign("Deux", "2026-10-05T07:30:00Z")
    await assign("Trois", "2026-10-05T08:30:00Z")
    await passAt("2026-10-05T09:00:00Z")
    expect(sent(), "moins de deux heures : on attend").toHaveLength(1)
    await passAt("2026-10-05T09:15:00Z")
    expect(sent().slice(1)).toEqual(["2 nouveaux exercices t'attendent : SVT."])

    await assign("Quatre", "2026-10-05T10:00:00Z")
    await passAt("2026-10-05T11:15:00Z")
    expect(sent()).toHaveLength(3)

    await assign("Cinq", "2026-10-05T15:00:00Z")
    await assign("Six", "2026-10-05T16:00:00Z")
    for (const time of ["2026-10-05T18:00:00Z", "2026-10-05T23:45:00Z", "2026-10-06T00:15:00Z", "2026-10-06T05:45:00Z"]) await passAt(time)
    expect(sent(), "la quatrième attend le lendemain matin").toHaveLength(3)
    await passAt("2026-10-06T06:00:00Z")
    expect(sent().slice(3)).toEqual(["2 nouveaux exercices t'attendent : SVT."])

    await passAt("2026-10-06T12:00:00Z")
    expect(sent(), "tout est annoncé").toHaveLength(4)
  }),
)

it(
  "un exercice rendu ou retiré pendant l'attente n'est pas annoncé ; une élève partie de la classe non plus",
  inRollback(async () => {
    const { awa, assign, archive } = await setup()
    await assign("Un", "2026-10-05T07:00:00Z")
    await passAt("2026-10-05T07:15:00Z")
    const done = await assign("Rendu", "2026-10-05T07:30:00Z")
    const removed = await assign("Retiré", "2026-10-05T07:30:00Z")
    await assign("Reste", "2026-10-05T07:30:00Z")
    await create("exercise_sessions", {
      student_id: awa.id,
      exercise_id: done.assignable_id,
      classroom_assignment_id: done.id,
      status: "completed",
      score_percent: 100,
      correct_count: 1,
      completed_at: new Date(),
    })
    expect((await archive(removed.public_id)).status).toBe(200)

    await passAt("2026-10-05T09:15:00Z")
    expect(sent().slice(1)).toEqual(["Ton prof de SVT t'a donné 1 exercice."])

    await assign("Après son départ", "2026-10-05T10:00:00Z")
    await db().updateTable("classroom_students").set({ left_at: new Date() }).where("student_id", "=", awa.id).execute()
    await passAt("2026-10-05T12:00:00Z")
    expect(sent()).toHaveLength(2)
  }),
)

// De vraies connexions concurrentes : jamais dans inRollback, qui tient tout sur une seule.
it("deux passages au même instant : le second passe son tour, un seul envoi", async () => {
  const { assign } = await setup()
  await assign("Méiose")
  let release = () => {}
  gateway.mockImplementation(() => new Promise((resolve) => (release = () => resolve("delivered"))))

  const first = pass()
  await vi.waitFor(() => expect(gateway).toHaveBeenCalledTimes(1))
  expect(await pass()).toEqual({})
  release()

  expect(await first).toEqual({ delivered: 1 })
  expect(gateway).toHaveBeenCalledTimes(1)
  expect(logs.filter(({ event }) => event === "push_pass_skipped")).toHaveLength(1)
  expect(await pass(), "le verrou est rendu").toEqual({})
  expect(gateway).toHaveBeenCalledTimes(1)
})
