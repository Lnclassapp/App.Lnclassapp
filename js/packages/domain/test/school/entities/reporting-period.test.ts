import { expect, test } from "vitest"
import { ReportingPeriod } from "../../../src/school/entities/reporting-period.ts"

const today = "2026-09-28"

test.each([
  ["7d", today, "2026-09-22"],
  ["30d", today, "2026-08-30"],
  ["year", today, "2026-09-01"],
  ["year", "2026-08-31", "2025-09-01"],
])("%s au %s part du %s, aujourd'hui compris", (key, day, since) => {
  expect(ReportingPeriod.parse(key, { today: day }).since).toBe(since)
})

test.each([[null], [""], ["365d"], [["7d"]]])("une clé absente ou inconnue (%j) vaut 7 jours", (key) => {
  const period = ReportingPeriod.parse(key, { today })
  expect([period.key, period.since]).toEqual(["7d", "2026-09-22"])
})

test("les clés, dans l'ordre de l'écran, et la clé par défaut", () => {
  expect(ReportingPeriod.KEYS).toEqual(["7d", "30d", "year"])
  expect(ReportingPeriod.DEFAULT).toBe("7d")
  expect(ReportingPeriod.parse("30d", { today })).toMatchObject({ key: "30d", isDefault: false })
  expect(ReportingPeriod.parse(null, { today }).isDefault).toBe(true)
})
