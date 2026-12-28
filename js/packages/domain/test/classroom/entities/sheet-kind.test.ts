import { expect, test } from "vitest"
import { SheetKind } from "../../../src/classroom/entities/sheet-kind.ts"

test("1 ou 2 exercices : interro ; 3 ou plus : devoir", () => {
  expect([1, 2, 3, 10].map(SheetKind.for)).toEqual(["interros", "interros", "devoirs", "devoirs"])
})
