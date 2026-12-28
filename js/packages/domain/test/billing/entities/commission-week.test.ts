import { describe, expect, it } from "vitest"
import { CommissionWeek } from "../../../src/billing/entities/commission-week.ts"

const at = (iso: string) => new Date(iso)

describe("CommissionWeek", () => {
  it("la semaine va du vendredi 00:00 au jeudi 23:59", () => {
    const week = CommissionWeek.containing(at("2026-11-12T23:59:59Z"))
    expect([week.startsOn, week.endsOn]).toEqual(["2026-11-06", "2026-11-12"])
    const covered = ["2026-11-06T00:00:00Z", "2026-11-12T23:59:59Z", "2026-11-13T00:00:00Z", "2026-11-05T23:59:59Z"].map((time) =>
      week.cover(at(time)),
    )
    expect(covered).toEqual([true, true, false, false])
  })

  it("le vendredi ouvre une nouvelle semaine, la précédente est celle qui vient de finir", () => {
    const friday = at("2026-11-13T08:00:00Z")
    expect(CommissionWeek.containing(friday).startsOn).toBe("2026-11-13")
    expect(CommissionWeek.previous({ at: friday }).startsOn).toBe("2026-11-06")
    expect(CommissionWeek.previous({ at: at("2026-11-12T20:00:00Z") }).startsOn).toBe("2026-10-30")
  })

  it("les dernières semaines écoulées, de la plus récente à la plus ancienne", () => {
    const weeks = CommissionWeek.recent(3, { at: at("2026-11-13T00:00:00Z") })
    expect(weeks.map((week) => week.startsOn)).toEqual(["2026-11-06", "2026-10-30", "2026-10-23"])
  })

  it("la commission est de 200 F par activation payante", () => {
    const week = CommissionWeek.containing(at("2026-11-07T00:00:00Z"))
    expect([week.commissionXof(2), week.commissionXof(0)]).toEqual([400, 0])
  })

  it("les bornes en temps sont en UTC, la fin est exclue", () => {
    const week = CommissionWeek.containing(at("2026-11-07T00:00:00Z"))
    expect([week.startsAt, week.endsAt]).toEqual([at("2026-11-06T00:00:00Z"), at("2026-11-13T00:00:00Z")])
  })
})
