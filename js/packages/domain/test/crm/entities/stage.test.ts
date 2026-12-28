import { describe, expect, it } from "vitest"
import { SchoolUsage } from "../../../src/crm/entities/school-usage.ts"
import { Stage } from "../../../src/crm/entities/stage.ts"
import { addDays } from "../../../src/shared/calendar-date.ts"

const TODAY = "2026-11-05"

describe("Stage", () => {
  // [titre, étape saisie, comptes rattachés, jours depuis la dernière activité, étape affichée]
  it.each<[string, string | null, number, number | null, string]>([
    ["CA-03 : rien de saisi, aucun compte", null, 0, null, "prospect"],
    ["CA-03 : prospect saisi", "prospect", 0, null, "prospect"],
    ["CA-04 : l'usage récent l'emporte sur « perdue »", "lost", 3, 3, "active"],
    ["CA-05 : « abonnée » l'emporte sans activité", "subscribed", 2, 30, "subscribed"],
    ["CA-05 : « abonnée » l'emporte sur l'usage", "subscribed", 2, 1, "subscribed"],
    ["le jour 13 est actif", null, 1, 13, "active"],
    ["le jour 14 ne l'est plus", null, 1, 14, "registered"],
    ["« perdue » l'emporte une fois l'activité arrêtée", "lost", 2, 40, "lost"],
    ["un compte rattaché rend l'école inscrite", null, 1, null, "registered"],
    ["… même après une démo", "demo_done", 1, null, "registered"],
    ["la démo se voit sans compte rattaché", "demo_done", 0, null, "demo_done"],
  ])("%s", (_title, saved, accountsCount, idleDays, expected) => {
    const lastActivityOn = idleDays === null ? null : addDays(TODAY, -idleDays)
    expect(Stage.resolve({ saved, accountsCount, lastActivityOn, today: TODAY })).toBe(expected)
    const usage = new SchoolUsage({ schoolId: 1, accountsCount, activeStudentsCount: 0, lastActivityOn, firstAttachedOn: null })
    expect(usage.stage({ saved, today: TODAY })).toBe(expected)
  })

  it("seuls les quatre jugements se saisissent, jamais « inscrite » ni « active »", () => {
    expect(Stage.TYPEABLE).toEqual(["prospect", "demo_done", "subscribed", "lost"])
    expect(Stage.DISPLAYED).toEqual(["prospect", "demo_done", "registered", "active", "subscribed", "lost"])
    expect(Stage.DISPLAYED.filter(Stage.isComputed)).toEqual(["registered", "active"])
  })
})
