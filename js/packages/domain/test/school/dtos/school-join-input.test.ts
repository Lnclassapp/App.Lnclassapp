import { expect, test } from "vitest"
import { SchoolInviteJoinInput } from "../../../src/school/dtos/school-invite-join-input.ts"
import { SchoolJoinInput } from "../../../src/school/dtos/school-join-input.ts"

const input = (drenaPublicId?: string | null, schoolPublicId?: string | null) => new SchoolJoinInput({ drenaPublicId, schoolPublicId })

test("IE-18 : la DRENA et l'établissement choisis, par leurs identifiants publics", () => {
  const join = input("drena-abidjan-1", "sch_7Kq2")
  expect(join.isValid).toBe(true)
  expect(join.toH()).toEqual({ drenaPublicId: "drena-abidjan-1", schoolPublicId: "sch_7Kq2" })
})

test("une DRENA ou un établissement absent : blank sous son champ", () => {
  expect(input(undefined, "sch-1").errors.toRecord()).toEqual({ drena_public_id: ["blank"] })
  expect(input("drena-1").errors.toRecord()).toEqual({ school_public_id: ["blank"] })
  expect(input("drena-1", "").errors.toRecord()).toEqual({ school_public_id: ["blank"] })
})

test("un identifiant forgé (octet nul, espaces, trop long) est oublié avant la base", () => {
  const forged = input("drena 1", "sch\u00001")
  expect(forged.toH()).toEqual({ drenaPublicId: null, schoolPublicId: null })
  expect(forged.errors.has("school_public_id")).toBe(true)
  expect(input(null, "x".repeat(65)).schoolPublicId).toBeNull()
  expect(input(null, "x".repeat(64)).schoolPublicId).toBe("x".repeat(64))
})

test("un jeton de lien est 12 caractères hexadécimaux ; toute autre forme est oubliée", () => {
  expect(new SchoolInviteJoinInput({ token: "0123456789ab" })).toMatchObject({ isValid: true, token: "0123456789ab" })
  for (const token of ["0123456789AB", "0123456789a", "0123456789ab\n", null]) {
    const invite = new SchoolInviteJoinInput({ token })
    expect(invite.toH()).toEqual({ token: null })
    expect(invite.errors.toRecord()).toEqual({ token: ["blank"] })
  }
})
