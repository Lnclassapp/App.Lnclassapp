import { expect, test } from "vitest"
import { Door } from "../../../src/analytics/entities/door.ts"

test("les portes « Bientôt disponible » sont les quatre de la maquette", () => {
  expect(Door.ALL).toEqual(["subscribe", "littera", "composa", "homework_ci"])
  expect(["littera", "practice", null].map((door) => Door.isValid(door))).toEqual([true, false, false])
})
