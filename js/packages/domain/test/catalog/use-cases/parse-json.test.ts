import { describe, expect, it } from "vitest"
import { parseJson } from "../../../src/catalog/use-cases/parse-json.ts"

const nested = (levels: number) => "[".repeat(levels) + "]".repeat(levels)

describe("parseJson", () => {
  it.each([
    '{"a":{"a":1},"b":[{"a":1},{"a":2}],"c":"a","d":"a"}',
    '{"a":"{\\"a\\":1,\\"a\\":2}","\\u0062":"\\ud83d\\ude00 \\\\ud800"}',
    nested(100),
  ])("lit comme JSON.parse : %s", (raw) => {
    expect(parseJson(raw)).toEqual(JSON.parse(raw))
  })

  // JavaScript les accepte tous, sauf les deux derniers ; json 3 de Ruby les refuse.
  it.each([
    ["une clé répétée", '{"a":1,"b":2,"a":3}'],
    ["une clé répétée, écrite autrement", '{"a":1,"\\u0061":3}'],
    ["une clé répétée dans un objet emboîté", '[{"a":1},{"b":[],"b":[]}]'],
    ["une moitié de caractère", '["\\ud800"]'],
    ["101 niveaux avec du contenu", `${"[".repeat(101)}1${"]".repeat(101)}`],
    ["une marque d'ordre des octets", "\ufeff{}"],
    ["un texte qui n'est pas du JSON", "{ pas du JSON"],
  ])("refuse %s", (_, raw) => {
    expect(() => parseJson(raw)).toThrow(SyntaxError)
  })
})
