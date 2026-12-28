import { describe, expect, it } from "vitest"
import { NotionSheet } from "../../../src/catalog/entities/notion-sheet.ts"
import { type Json, rawNotion, times, without } from "./fixtures.ts"

/** Le gabarit d'une notion (ADR-0116 §4.1), une règle par cas. */
const raw = (changes: Json = {}): Json => ({ ...without(rawNotion(), "name", "figure"), ...changes })
const example = (steps: unknown, statement = "x") => ({ statement, steps })
const NINE = times(9, (index) => `Étape ${index}`)

describe("errorsFor", () => {
  it.each<[string, Json]>([
    ["une notion complète", raw()],
    ["un piège de 1 200 caractères", raw({ pitfall: "a".repeat(1_200) })],
  ])("accepte %s", (_, value) => expect(NotionSheet.errorsFor(value)).toEqual([]))

  it.each<[string, Json, string[][]]>([
    ["un résumé vide", raw({ remember: "  " }), [["remember", "blank"]]],
    ["un piège absent", raw({ pitfall: null }), [["pitfall", "blank"]]],
    ["un résumé de 1 201 caractères", raw({ remember: "a".repeat(1_201) }), [["remember", "too_long"]]],
    ["un résumé qui n'est pas un texte", raw({ remember: 12 }), [["remember", "blank"]]],
    ["une étape de 301 caractères", raw({ method: ["a".repeat(301), "b"], example: example(["x", "y"]) }), [["method[0]", "too_long"]]],
    ["un exemple sans toutes les étapes", raw({ example: example(["Une seule étape."]) }), [["example.steps", "example_steps_mismatch"]]],
    ["un exemple sans énoncé", raw({ example: example(["a", "b", "c"], "") }), [["example.statement", "blank"]]],
    [
      "une méthode et un exemple en texte",
      raw({ method: "étapes", example: "exemple" }),
      [
        ["method", "invalid_count"],
        ["example.statement", "blank"],
      ],
    ],
    ["des étapes d'exemple en texte", raw({ example: example("étapes") }), [["example.steps", "example_steps_mismatch"]]],
  ])("refuse %s, sans lever", (_, value, expected) => expect(NotionSheet.errorsFor(value)).toEqual(expected))

  it.each([["1 étape", ["Une seule."]] as const, ["9 étapes", NINE] as const])("refuse une méthode de %s", (_, method) =>
    expect(NotionSheet.errorsFor(raw({ method, example: example(method) }))).toContainEqual(["method", "invalid_count"]),
  )
})

it("fromRaw lit la fiche, avec la clé de la figure citée", () => {
  const sheet = NotionSheet.fromRaw(raw({ figure: "triangle-thales" }))
  expect(sheet.methodSteps).toHaveLength(3)
  expect(sheet.exampleStatement).toBe("Simplifier $\\sqrt{72}$.")
  expect(sheet.figureKey).toBe("triangle-thales")
})
