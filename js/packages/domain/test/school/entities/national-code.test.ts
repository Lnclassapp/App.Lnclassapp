import { expect, test } from "vitest"
import { JoinRequest } from "../../../src/school/entities/join-request.ts"
import { NationalCode } from "../../../src/school/entities/national-code.ts"

test.each([
  [" 012 345 ", "012345"],
  ["012-345", "012345"],
  ["  ", null],
  ["\u00a0", null],
  [null, null],
  [12_345, "012345"],
  [0, "000000"],
  [1_234_567, "1234567"],
  [-5, "5"],
])("CP-09 : %j se normalise en %j ; un entier de l'import garde ses zéros", (raw, code) => {
  expect(NationalCode.normalize(raw)).toBe(code)
})

test("exactement 6 chiffres", () => {
  expect(NationalCode.isValid("012345")).toBe(true)
  expect(["12345", "1234567", "12345a", "012345\n", null].filter(NationalCode.isValid)).toEqual([])
})

test("CP-11 : seule une demande en attente se décide", () => {
  const request = (status: string) => new JoinRequest({ id: 1, publicId: "r", teacherId: 2, schoolId: 3, status, teacherName: "A" })
  expect(request("pending").isPending).toBe(true)
  expect(request("approved").isPending).toBe(false)
})

test("CP-14 : 5 demandes en attente au plus par établissement (défaut, à confirmer)", () => {
  expect(JoinRequest.MAX_PENDING_PER_SCHOOL).toBe(5)
})
