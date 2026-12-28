import { describe, expect, it } from "vitest"
import { Access } from "../../../src/billing/entities/access.ts"
import { Offer } from "../../../src/billing/entities/offer.ts"
import type { CalendarDate } from "../../../src/shared/calendar-date.ts"

type Options = { until?: CalendarDate; betaEndsOn?: CalendarDate | null }

/** Par défaut, bêta fermée au jour de la mise en ligne : exactement la règle de l'offre de lancement. */
const access = (created: CalendarDate, today: CalendarDate, { until, betaEndsOn = Offer.LAUNCH_ON }: Options = {}) =>
  Access.for({ accountCreatedOn: created, today, subscribedUntil: until ?? null, betaEndsOn })

const END = "2027-03-01"

describe("Access", () => {
  it.each<[string, CalendarDate, CalendarDate, Options, string, number | null]>([
    ["le jour de la création il reste 7 jours", "2026-11-09", "2026-11-09", {}, "free", 7],
    ["le 7e jour est encore gratuit", "2026-11-09", "2026-11-15", {}, "free", 1],
    ["le 8e jour est bloqué", "2026-11-09", "2026-11-16", {}, "blocked", 0],
    ["un compte antérieur à la mise en ligne est gratuit jusqu'au 15", "2026-10-01", "2026-11-15", {}, "free", 1],
    ["… et bloqué le 16", "2026-10-01", "2026-11-16", {}, "blocked", 0],
    ["un abonnement échu ne protège plus", "2026-10-01", "2027-08-01", { until: "2027-07-31" }, "blocked", 0],
    ["en bêta, un compte ancien n'est pas bloqué", "2026-10-01", "2027-01-16", { betaEndsOn: null }, "beta", null],
    ["avant la date de fin, la bêta est ouverte", "2026-10-01", "2027-02-28", { betaEndsOn: END }, "beta", null],
    ["fin de bêta, compte ancien : 7 jours", "2026-10-01", "2027-03-01", { betaEndsOn: END }, "free", 7],
    ["fin de bêta, compte ancien : dernier jour", "2026-10-01", "2027-03-07", { betaEndsOn: END }, "free", 1],
    ["fin de bêta, compte ancien : bloqué", "2026-10-01", "2027-03-08", { betaEndsOn: END }, "blocked", 0],
    ["fin de bêta, compte créé pendant : 7 jours", "2027-02-20", "2027-03-01", { betaEndsOn: END }, "free", 7],
    ["fin de bêta, compte créé pendant : dernier jour", "2027-02-20", "2027-03-07", { betaEndsOn: END }, "free", 1],
    ["fin de bêta, compte créé pendant : bloqué", "2027-02-20", "2027-03-08", { betaEndsOn: END }, "blocked", 0],
    ["un compte créé après la fin compte depuis sa création", "2027-03-05", "2027-03-05", { betaEndsOn: END }, "free", 7],
  ])("%s", (_title, created, today, options, status, daysLeft) => {
    const result = access(created, today, options)
    expect([result.status, result.daysLeft, result.isBlocked]).toEqual([status, daysLeft, status === "blocked"])
    expect(result.isSubscriptionPending).toBe(status === "free" || status === "blocked")
  })

  it.each<[CalendarDate, CalendarDate | null]>([
    ["2027-07-31", Offer.LAUNCH_ON],
    ["2027-01-16", null],
  ])("un abonné le reste jusqu'à sa date incluse, bêta ou non : %s", (today, betaEndsOn) => {
    const result = access("2026-10-01", today, { until: "2027-07-31", betaEndsOn })
    expect([result.status, result.subscribedUntil, result.daysLeft]).toEqual(["subscribed", "2027-07-31", null])
  })

  it("sans argument, le réglage de l'offre décide : la bêta est ouverte", () => {
    expect(Offer.BETA_ENDS_ON).toBeNull()
    expect(Access.for({ accountCreatedOn: "2026-10-01", today: "2027-01-16", subscribedUntil: null }).status).toBe("beta")
  })

  it("l'accès sans restriction ne bloque jamais et n'invite pas à s'abonner", () => {
    const result = Access.unrestricted()
    expect([result.status, result.isBlocked, result.isSubscriptionPending]).toEqual(["subscribed", false, false])
  })
})
