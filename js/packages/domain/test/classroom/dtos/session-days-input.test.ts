import { expect, test } from "vitest"
import { AssignmentInput } from "../../../src/classroom/dtos/assignment-input.ts"
import { SessionDaysInput, type WeekdaysEntry } from "../../../src/classroom/dtos/session-days-input.ts"

const days = (weekdays: WeekdaysEntry, classroomPublicId = "cls123") => new SessionDaysInput({ classroomPublicId, weekdays })
const assignment = (weekdays?: WeekdaysEntry) =>
  new AssignmentInput({
    classroomPublicId: "cls123",
    assignableType: "Exercise",
    assignableKey: "ex123",
    ...(weekdays === undefined ? {} : { weekdays }),
  })
const errorsOf = (input: SessionDaysInput | AssignmentInput) => (input.isValid ? {} : input.errors.toRecord())

test("lit les cases cochées, champ caché vide compris, en jours triés et dédoublonnés", () => {
  const input = days(["", "4", "1", "4"])
  expect(input.isValid).toBe(true)
  expect(input.weekdays).toEqual([1, 4])
})

test.each([[null], [[]], [[""]]])("%j : aucune case cochée est refusé", (weekdays) => {
  expect(errorsOf(days(weekdays))).toEqual({ weekdays: ["blank"] })
})

test.each([[["6"]], [["1", "6"]], [["7"]], [["0"]], [["lundi"]], [["1", "1.5"]], [["0x1"]]])(
  "%j : hors du lundi au vendredi, ou illisible",
  (weekdays) => {
    expect(errorsOf(days(weekdays))).toEqual({ weekdays: ["inclusion"] })
  },
)

test("exige la classe", () => {
  expect(errorsOf(days(["1"], " "))).toEqual({ classroom_public_id: ["blank"] })
})

test("assignation sans l'étape des jours : weekdays est null", () => {
  expect(errorsOf(assignment())).toEqual({})
  expect(assignment().weekdays).toBeNull()
})

test("assignation avec des jours cochés : des entiers", () => {
  expect(errorsOf(assignment(["", "4", "1"]))).toEqual({})
  expect(assignment(["", "4", "1"]).weekdays).toEqual([1, 4])
})

test.each<[WeekdaysEntry, string]>([
  [[], "blank"],
  [[""], "blank"],
  [["1", "7"], "inclusion"],
  [["6"], "inclusion"],
])("assignation avec %j : %s", (weekdays, error) => {
  expect(errorsOf(assignment(weekdays))).toEqual({ weekdays: [error] })
})
