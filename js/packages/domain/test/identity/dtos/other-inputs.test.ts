import { expect, test } from "vitest"
import { InvitationAcceptanceInput } from "../../../src/identity/dtos/invitation-acceptance-input.ts"
import { PinChangeInput } from "../../../src/identity/dtos/pin-change-input.ts"
import { SchoolStaffInvitationInput } from "../../../src/identity/dtos/school-staff-invitation-input.ts"
import { TeacherMaterialsInput } from "../../../src/identity/dtos/teacher-materials-input.ts"
import { TeamInvitationInput } from "../../../src/identity/dtos/team-invitation-input.ts"
import type { Validated } from "../../../src/identity/validation.ts"

const errors = (input: Validated) => (input.isValid ? {} : input.errors.toRecord())
const person = { lastName: "Kouassi", firstName: "Aya", gender: "female", pin: "2468", pinConfirmation: "2468" }

// Saisies sans test Ruby propre : un cas par règle.
test.each<[string, Validated, object]>([
  ["une invitation acceptée complète", new InvitationAcceptanceInput(person), {}],
  [
    "une invitation acceptée vide",
    new InvitationAcceptanceInput(),
    { last_name: ["blank"], first_name: ["blank"], gender: ["inclusion"], pin: ["blank"] },
  ],
  [
    "une confirmation différente",
    new InvitationAcceptanceInput({ ...person, pinConfirmation: "1" }),
    { pin_confirmation: ["confirmation"] },
  ],
  ["une confirmation absente n'est pas comparée", new InvitationAcceptanceInput({ ...person, pinConfirmation: null }), {}],
  ["un changement de PIN", new PinChangeInput({ currentPin: "1357", pin: "2468", pinConfirmation: "2468" }), {}],
  [
    "un changement de PIN fautif",
    new PinChangeInput({ currentPin: "", pin: "12a4", pinConfirmation: "" }),
    { current_pin: ["blank"], pin: ["invalid"], pin_confirmation: ["confirmation"] },
  ],
  ["une invitation de direction", new SchoolStaffInvitationInput({ contact: "07 01 02 03 04", position: "head" }), {}],
  [
    "une invitation de direction fautive",
    new SchoolStaffInvitationInput({ contact: "0801020304", position: "censor" }),
    { contact: ["invalid"], position: ["blank"] },
  ],
  ["une invitation d'équipe", new TeamInvitationInput({ contact: "0701020304", teamRole: "field" }), {}],
  ["une invitation d'équipe fautive", new TeamInvitationInput({ teamRole: "boss" }), { team_role: ["inclusion"], contact: ["blank"] }],
])("%s", (_, input, expected) => {
  expect(errors(input)).toEqual(expected)
})

test("les matières : slugs bien formés, sans doublon, quatre au plus", () => {
  const slugs = (materialSlugs: unknown) => new TeacherMaterialsInput({ materialSlugs }).materialSlugs
  expect(slugs(["svt", ["maths"], 3, "a\0", "SVT", "svt", "maths"])).toEqual(["svt", "maths"])
  expect(slugs(["a", "b", "c", "d", "e"])).toEqual(["a", "b", "c", "d"])
  expect(slugs("svt")).toEqual(["svt"])
  expect([slugs(null), slugs(undefined)]).toEqual([[], []])
})
