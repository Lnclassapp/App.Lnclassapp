import { expect, test } from "vitest"
import { StaffPosition } from "../../../src/school/entities/staff-position.ts"

test("quatre fonctions, dans l'ordre du formulaire", () => {
  expect(StaffPosition.ALL).toEqual(["head", "deputy", "educator", "secretary"])
  expect(["secretary", "principal", null].map(StaffPosition.isValid)).toEqual([true, false, false])
})

test("chef et adjoint sont de rang gestion ; ni éducateur, ni secrétaire, ni rien, ni une valeur inconnue", () => {
  expect(StaffPosition.ALL.map(StaffPosition.rank)).toEqual(["management", "management", "school_life", "school_life"])
  expect([null, "", "principal", "censor"].filter(StaffPosition.isManagement)).toEqual([])
})

test.each([
  ["deputy", "public", "deputy_public"],
  ["deputy", "private", "deputy_private"],
  ["deputy", "mixed", "deputy_private"],
  ["deputy", null, "deputy_any"],
  ["head", "public", "head"],
])("ED-03 : %s dans un établissement %s se lit %s", (position, schoolType, key) => {
  expect(StaffPosition.labelKey(position, { schoolType })).toBe(key)
})

test("ED-03 : sans établissement connu, les deux libellés de l'adjoint", () => {
  expect(StaffPosition.labelKey("deputy")).toBe("deputy_any")
})
