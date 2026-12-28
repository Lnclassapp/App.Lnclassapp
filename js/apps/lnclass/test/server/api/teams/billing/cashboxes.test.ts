import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, expect, test, vi } from "vitest"
import type { CashboxModel } from "#contracts/teams/billing/cashboxes.ts"
import { cardRepository } from "#server/api/billing/cards.ts"
import cashboxes from "#server/api/teams/billing/cashboxes.routes.ts"
import { expectRights, signInAs, testApp, visitor, withDatabase } from "../../../../support/index.ts"
import { boutiqueAwa, travelTo } from "../../billing/support.ts"

withDatabase()
testApp(cashboxes)
afterEach(() => void vi.useRealTimers())

const PATH = "/api/teams/caisse"

/** La caisse lue par l'équipe à cet instant. */
async function cashboxAt(at: string) {
  travelTo(at)
  return (await (await signInAs("team")).get<CashboxModel>(PATH)).json
}

test(
  "un visiteur va à la connexion ; un enseignant, un élève et la direction reçoivent 403",
  inRollback(async () => {
    expect(await visitor().get(PATH)).toMatchObject({ status: 401, json: { redirect: "/login" } })
    await expectRights(`GET ${PATH}`, { team: 200, teacher: 403, student: 403, school_admin: 403 })
  }),
)

test(
  "le vendredi 13 : ce que doit la Boutique Awa, ses cartes en circulation et la commission de la semaine",
  inRollback(async () => {
    const { awa } = await boutiqueAwa()
    const { pastWeeks, ...cashbox } = await cashboxAt("2026-11-13T12:00:00Z")
    expect(cashbox).toEqual({
      relays: [
        {
          publicId: awa.public_id,
          name: "Boutique Awa",
          issuedCount: 20,
          activatedCount: 3,
          cancelledCount: 2,
          inCirculation: 15,
          remittedXof: 20_000,
          dueXof: 10_000,
        },
      ],
      lastWeek: {
        startsOn: "2026-11-06",
        endsOn: "2026-11-12",
        lines: [{ name: "Boutique Awa", activations: 2, commissionXof: 400 }],
        totalActivations: 2,
        totalXof: 400,
      },
      currentWeekActivations: 1,
      schools: [],
    })
    expect(pastWeeks).toHaveLength(8)
  }),
)

test(
  "une semaine sans activation est vide, les semaines précédentes suivent",
  inRollback(async () => {
    await boutiqueAwa()
    const { lastWeek, pastWeeks } = await cashboxAt("2026-11-27T12:00:00Z")
    expect(lastWeek).toEqual({ startsOn: "2026-11-20", endsOn: "2026-11-26", lines: [], totalActivations: 0, totalXof: 0 })
    expect(pastWeeks[0]).toMatchObject({ startsOn: "2026-11-13", totalActivations: 1 })
  }),
)

test(
  "la commission cumulée de chaque école, sans identifiant interne",
  inRollback(async () => {
    const { issued } = await boutiqueAwa()
    const school = await create("schools", { name: "Collège Saint Michel" })
    for (const card of issued.slice(0, 3)) {
      const student = await create("users")
      await cardRepository().activate({ cardId: Number(card.id), studentId: student.id, schoolId: school.id, at: new Date("2026-11-13") })
    }
    const { schools } = await cashboxAt("2026-11-13T12:00:00Z")
    expect(schools).toEqual([{ name: "Collège Saint Michel", subscriptions: 3, commissionXof: 3_000 }])
  }),
)

test(
  "sans point relais, la caisse est vide",
  inRollback(async () => {
    for (const table of ["billing_activation_cards", "billing_card_batches", "billing_remittances", "billing_relay_points"] as const)
      await db().deleteFrom(table).execute()
    expect(await cashboxAt("2026-11-13T12:00:00Z")).toMatchObject({ relays: [], schools: [] })
  }),
)
