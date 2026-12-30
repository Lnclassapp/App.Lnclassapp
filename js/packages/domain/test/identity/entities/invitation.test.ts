import { expect, test } from "vitest"
import { Invitation, type InvitationFields } from "../../../src/identity/entities/invitation.ts"

const NOW = new Date("2026-09-25T12:00:00Z")

const invitation = (overrides: Partial<InvitationFields> = {}) =>
  new Invitation({
    id: 1,
    kind: "team",
    contact: "0701020304",
    teamRole: "admin",
    expiresAt: new Date(NOW.getTime() + 3_600_000),
    ...overrides,
  })

test("génère un jeton base58 de 32 caractères", () => {
  expect(Invitation.generateToken()).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32}$/)
  expect(Invitation.TTL).toBe(259_200_000)
})

test("passe par les quatre statuts", () => {
  expect(invitation().status({ now: NOW })).toBe("pending")
  expect(invitation({ expiresAt: NOW }).status({ now: NOW })).toBe("expired")
  expect(invitation({ revokedAt: NOW }).status({ now: NOW })).toBe("revoked")
  expect(invitation({ acceptedAt: NOW, revokedAt: NOW }).status({ now: NOW })).toBe("accepted")
})

test("refuse un type inconnu", () => {
  expect(() => invitation({ kind: "parent" })).toThrow("type d'invitation inconnu")
  expect(invitation().schoolId).toBeNull()
})

// ADR-0092 §4.2 (réponse DIR-4 du porteur) : une école et une fonction, obligatoires.
test("une invitation de direction porte une école et une des quatre fonctions", () => {
  const staff = { kind: "school_staff", teamRole: null, schoolId: 7 }
  expect(invitation({ ...staff, position: "deputy" })).toMatchObject({ schoolId: 7, position: "deputy" })
  expect(Invitation.POSITIONS).toEqual(["head", "deputy", "educator", "secretary"])
  expect(() => invitation(staff)).toThrow("exige une fonction")
  expect(() => invitation({ ...staff, position: "censor" })).toThrow("fonction inconnue")
})

test.each<[Partial<InvitationFields>, string]>([
  [{ teamRole: null }, "exige un rôle"],
  [{ teamRole: "boss" }, "exige un rôle"],
  [{ position: "janitor" }, "fonction inconnue"],
  [{ kind: "school_staff", teamRole: null, position: "educator" }, "exige une école"],
])("refuse une invitation incohérente avec son type : %o", (overrides, message) => {
  expect(() => invitation(overrides)).toThrow(message)
})
