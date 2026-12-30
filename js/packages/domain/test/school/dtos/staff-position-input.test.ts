import { expect, test } from "vitest"
import { StaffPositionInput } from "../../../src/school/dtos/staff-position-input.ts"

test("une fonction de la liste est valide ; absente ou inconnue, elle est à choisir", () => {
  expect(new StaffPositionInput({ position: "deputy" })).toMatchObject({ isValid: true, position: "deputy" })
  for (const position of [null, "", "principal"]) {
    expect(new StaffPositionInput({ position }).errors.toRecord()).toEqual({ position: ["blank"] })
  }
})
