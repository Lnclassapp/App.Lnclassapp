import { expect, test } from "vitest"
import { IllustrationInput } from "../../../src/communication/dtos/illustration-input.ts"
import { Illustration } from "../../../src/communication/entities/illustration.ts"
import { fileOf, latin1, unread, zeros } from "../builders.ts"

const file = fileOf(latin1("<svg/>"))

test.each([
  ["  Sac   d'école ", "Sac d'école", {}],
  ["a".repeat(30), "a".repeat(30), {}],
  ["a".repeat(31), "a".repeat(31), { name: [{ code: "too_long", count: 30 }] }],
  [" ", "", { name: ["blank"] }],
  [null, "", { name: ["blank"] }],
])("le nom %j", (name, cleaned, errors) => {
  const dto = new IllustrationInput({ name, file })
  expect(dto.name).toBe(cleaned)
  expect(dto.isValid("add")).toBe(Object.keys(errors).length === 0)
  expect(dto.errors.toRecord()).toEqual(errors)
})

test("le fichier n'est exigé qu'à l'ajout, et pesé avant toute lecture", () => {
  const added = (sent: typeof file | null) => {
    const dto = new IllustrationInput({ name: "Sac", file: sent })
    dto.isValid("add")
    return dto.errors.toRecord()
  }
  expect(new IllustrationInput({ name: "Sac" }).isValid()).toBe(true)
  expect(added(null)).toEqual({ file: ["blank"] })
  expect(added(unread(Illustration.MAX_BYTES + 1))).toEqual({ file: [{ code: "too_heavy", count: 50 }] })
  expect(added(unread(Illustration.MAX_BYTES))).toEqual({})
})

test("jamais plus de 50 Ko lus, même d'un flux au poids annoncé trompeur", () => {
  const dto = new IllustrationInput({ name: "Sac", file: { size: 10, read: () => zeros(Illustration.MAX_BYTES + 5) } })
  expect(dto.isValid("add")).toBe(true)
  expect(dto.bytes.length).toBe(Illustration.MAX_BYTES)
})
