import { expect, test } from "vitest"
import { NumberEntryInput } from "../../../src/identity/dtos/number-entry-input.ts"
import { StudentEntryInput } from "../../../src/identity/dtos/student-entry-input.ts"

const errors = (input: NumberEntryInput) => (input.isValid ? {} : input.errors.toRecord())

// Sans test Ruby propre : la règle vit dans number_entry_input.rb.
test("le numéro seul est une recherche : le code absent n'est pas une erreur", () => {
  const input = new NumberEntryInput({ contact: "0701020304" })
  expect(input.isLookup).toBe(true)
  expect(errors(input)).toEqual({})
})

test.each([
  ["un code vide est un code", { contact: "0701020304", pin: "" }, { pin: ["blank"] }],
  ["un code hors format", { contact: "0701020304", pin: "12a4" }, { pin: ["invalid"] }],
  ["un numéro absent", { contact: " " }, { contact: ["blank"] }],
  ["un numéro hors format ne se dit pas obligatoire", { contact: "0801020304" }, { contact: ["invalid"] }],
  ["un client inconnu", { contact: "0701020304", client: "ios" }, { client: ["inclusion"] }],
])("%s", (_, fields, expected) => {
  expect(errors(new NumberEntryInput(fields))).toEqual(expected)
})

test("la saisie de l'élève a la même règle et ses propres textes", () => {
  expect(errors(new StudentEntryInput({ contact: "" }))).toEqual({ contact: ["blank"] })
  expect(StudentEntryInput.modelKey).toBe("dtos/identity/student_entry_input")
})
