import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, describe, expect, test, vi } from "vitest"
import type { SubscriptionModel } from "#contracts/billing/subscriptions.ts"
import { cardRepository } from "#server/api/billing/cards.ts"
import subscriptions from "#server/api/billing/subscriptions.routes.ts"
import { expectRights, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { boutiqueAwa, closeBeta, enrolled, travelTo } from "./support.ts"

withDatabase()
testApp(subscriptions)

const PATH = "/api/abonnement"
const AWA = { name: "Boutique Awa", location: "Près du marché", phone: "07 00 00 00 00" }

test(
  "un enseignant, la direction et l'équipe reçoivent 403",
  inRollback(() => expectRights(`GET ${PATH}`, { visitor: 401, student: 200, teacher: 403, school_admin: 403, team: 403 })),
)

test(
  "un visiteur est renvoyé à la connexion",
  inRollback(async () => {
    expect(await visitor().get(PATH)).toMatchObject({ status: 401, json: { redirect: "/login" } })
  }),
)

describe("après la bêta", () => {
  closeBeta()

  /** L'élève inscrit au lancement, et la Boutique Awa qui sert (ou non) son école. */
  async function setup({ served = true } = {}) {
    travelTo("2026-11-09T08:00:00Z")
    const { awa, issued } = await boutiqueAwa()
    const student = await signInAs("student", { created_at: new Date() })
    const school = await enrolled(student.user.id)
    const serve = (schoolId = school.id) => create("billing_relay_point_schools", { relay_point_id: awa.id, school_id: schoolId })
    if (served) await serve()
    return { student, awa, issued, school, serve }
  }

  test.each([
    ["période gratuite : les jours restants et le point relais de l'école", "2026-11-10T08:00:00Z", { status: "free", daysLeft: 6 }],
    ["bloqué : la période gratuite est terminée, le point relais est nommé", "2026-11-20T08:00:00Z", { status: "blocked", daysLeft: 0 }],
  ])("%s", (_, at, access) =>
    inRollback(async () => {
      const { student } = await setup()
      travelTo(at)
      expect((await student.get(PATH)).json).toEqual({ access: { ...access, subscribedUntil: null }, relayPoints: [AWA] })
    })(),
  )

  test(
    "un point relais d'une autre école ou désactivé n'est pas montré",
    inRollback(async () => {
      const { student, awa, serve } = await setup({ served: false })
      const shown = async () => (await student.get<SubscriptionModel>(PATH)).json.relayPoints
      await serve((await create("schools")).id)
      expect(await shown()).toEqual([])
      await serve()
      expect(await shown()).toEqual([AWA])
      await db().updateTable("billing_relay_points").set({ active: false }).where("id", "=", awa.id).execute()
      expect(await shown()).toEqual([])
    }),
  )

  test(
    "un élève sans école n'a aucun point relais",
    inRollback(async () => {
      const { json } = await (await signInAs("student")).get<SubscriptionModel>(PATH)
      expect(json.relayPoints).toEqual([])
    }),
  )

  test(
    "abonné : la date de fin, sans point relais",
    inRollback(async () => {
      const { student, issued, school } = await setup()
      await cardRepository().activate({ cardId: Number(issued[0]?.id), studentId: student.user.id, schoolId: school.id, at: new Date() })
      expect((await student.get(PATH)).json).toEqual({
        access: { status: "subscribed", daysLeft: null, subscribedUntil: "2027-07-31" },
        relayPoints: [],
      })
    }),
  )
})

describe("pendant la bêta", () => {
  afterEach(() => void vi.useRealTimers())

  test(
    "Mon abonnement dit l'accès bêta, sans compte à rebours, deux mois après la création du compte",
    inRollback(async () => {
      travelTo("2027-01-20T08:00:00Z")
      const student = await signInAs("student", { created_at: new Date("2026-11-20T08:00:00Z") })
      expect((await student.get<SubscriptionModel>(PATH)).json.access).toEqual({ status: "beta", daysLeft: null, subscribedUntil: null })
    }),
  )
})
