import { expect, test } from "vitest"
import { Staff, type StaffAttributes } from "../../../src/school/entities/staff.ts"

const NOW = new Date("2026-10-04T12:00:00Z")
const DAY = 86_400_000
const at = (offset: number) => new Date(NOW.getTime() + offset)
const staff = (overrides: Partial<StaffAttributes> = {}) =>
  new Staff({
    userId: 1,
    userPublicId: "u",
    schoolId: 2,
    joinedVia: "code",
    joinedAt: NOW,
    archivedAt: null,
    archivedById: null,
    position: "deputy",
    ...overrides,
  })

test("seule la fonction « head » est chef d'établissement", () => {
  expect(staff({ position: "head" }).isHead).toBe(true)
  expect(staff({ position: "deputy" }).isHead).toBe(false)
})

test("plafond, durée du nouvel arrivant et conservation sont ceux de la décision", () => {
  expect([Staff.CODE_CAP, Staff.NEWCOMER_DAYS, Staff.RETENTION_DAYS]).toEqual([3, 7, 30])
})

test("une direction est nouvel arrivant 7 jours, puis ne l'est plus", () => {
  expect(staff({ joinedAt: at(-7 * DAY + 1000) }).isNewcomer(NOW)).toBe(true)
  expect(staff({ joinedAt: at(-7 * DAY) }).isNewcomer(NOW)).toBe(false)
})

test("un compte archivé est supprimé 30 jours après", () => {
  expect(staff()).toMatchObject({ isArchived: false, deletionDueAt: null })
  expect(staff({ archivedAt: NOW })).toMatchObject({ isArchived: true, deletionDueAt: at(30 * DAY) })
})

test("distingue l'arrivée par le code de l'invitation", () => {
  expect(staff().isByCode).toBe(true)
  expect(staff({ joinedVia: "invitation" }).isByCode).toBe(false)
})
