import { expect, test } from "vitest"
import { TeacherMaterials } from "../../../src/identity/entities/teacher-materials.ts"
import { failure, success } from "../../../src/shared/result.ts"

// ADR-0103 §4.2 (EPM-04, EPM-05).
test.each([
  ["une matière suffit", [7], success([7])],
  ["trois matières gardent leur ordre, sans doublon ni vide", [9, null, 7, 9, 8], success([9, 7, 8])],
  ["aucune matière : « blank »", [null], failure("invalid", { material_slugs: ["blank"] })],
  ["quatre matières : « too_many »", [1, 2, 3, 4], failure("invalid", { material_slugs: ["too_many"] })],
])("%s", (_, ids, result) => {
  expect(TeacherMaterials.build(ids)).toEqual(result)
})

test("de 1 à 3 matières", () => {
  expect([TeacherMaterials.MIN, TeacherMaterials.MAX]).toEqual([1, 3])
})
