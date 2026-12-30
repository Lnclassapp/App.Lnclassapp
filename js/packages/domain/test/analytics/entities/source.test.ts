import { expect, test } from "vitest"
import { Source } from "../../../src/analytics/entities/source.ts"

test.each([
  ["whatsapp", "whatsapp"],
  ["  Facebook ", "facebook"],
  [null, "direct"],
  ["", "direct"],
  ["   ", "direct"],
  ["newsletter", "unknown"],
  ["x".repeat(200), "unknown"],
  [["whatsapp"], "unknown"],
])("la source %j vaut %s", (raw, source) => {
  expect(Source.normalize(raw)).toBe(source)
})

test("ALL tient dans les 24 caractères de la colonne", () => {
  expect(Source.ALL).toEqual(["facebook", "tiktok", "whatsapp", "ecole", "linkedin", "direct", "unknown"])
  expect(Source.ALL.every((source) => source.length <= 24)).toBe(true)
})
