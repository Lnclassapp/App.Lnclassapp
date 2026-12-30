import { create, inRollback } from "@lnclass/db/testing"
import { SchoolHoliday } from "@lnclass/domain/school/entities/school-holiday"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { Result } from "@lnclass/domain/shared/result"
import { expect, it } from "vitest"
import { SchoolHolidayRepository } from "#server/infrastructure/school/repositories/school-holiday-repository.ts"
import { withDatabase } from "../../identity/repositories/support.ts"

const repository = new SchoolHolidayRepository()
const date = (text: string) => text as CalendarDate
const unwrap = (result: Result<SchoolHoliday>): SchoolHoliday => {
  if (!result.ok) throw new Error(result.code)
  return result.value
}
const add = async (startsOn: string, endsOn: string, label: string) =>
  unwrap(await repository.add({ holiday: new SchoolHoliday({ startsOn: date(startsOn), endsOn: date(endsOn), label }) }))
const toussaint = () => add("2026-10-19", "2026-11-01", "Toussaint")
const christmas = () => add("2026-12-21", "2027-01-03", "Noël 2026")
const between = async (from: string, to: string) =>
  (await repository.between({ from: date(from), to: date(to) })).map((holiday) => holiday.label)

withDatabase()

it(
  "add rend l'entité avec son id ; all liste la plus récente d'abord",
  inRollback(async () => {
    const [old, recent] = [await toussaint(), await christmas()]
    expect(old).toMatchObject({ id: expect.any(Number), publicId: expect.stringMatching(/^\w{14}$/) })
    expect(await repository.all()).toEqual([recent, old])
    expect(recent.endsOn).toBe("2027-01-03")
  }),
)

it(
  "between garde les périodes qui touchent l'intervalle, bornes comprises",
  inRollback(async () => {
    await christmas()
    await toussaint()
    expect(await between("2027-01-03", "2027-01-10")).toEqual(["Noël 2026"])
    expect(await between("2026-10-01", "2026-10-19")).toEqual(["Toussaint"])
    expect(await between("2026-11-02", "2026-12-20")).toEqual([])
    expect(await between("2026-10-01", "2027-01-31")).toEqual(["Toussaint", "Noël 2026"])
  }),
)

it(
  "remove rend la période retirée et garde les autres, not_found si elle est inconnue",
  inRollback(async () => {
    const [holiday, kept] = [await christmas(), await toussaint()]
    expect(unwrap(await repository.remove(holiday))).toEqual(holiday)
    expect(await repository.all()).toEqual([kept])
    expect(await repository.remove(holiday)).toMatchObject({ code: "not_found" })
  }),
)

it(
  "la base refuse une fin avant le début",
  inRollback(async () => {
    const inverted = create("school_holidays", { starts_on: date("2026-12-21"), ends_on: date("2026-12-20") })
    await expect(inverted).rejects.toMatchObject({ code: "23514" })
  }),
)
