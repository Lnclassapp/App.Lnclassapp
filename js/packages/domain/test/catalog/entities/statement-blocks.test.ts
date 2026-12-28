import { describe, expect, it } from "vitest"
import { StatementBlocks } from "../../../src/catalog/entities/statement-blocks.ts"
import { type Json, times } from "./fixtures.ts"

/** ADR-0115, menace I9 : le sujet d'un exercice, une liste de blocs (paragraph, box, table), dix au plus. */
const paragraph = (text: unknown = "Un énoncé"): Json => ({ type: "paragraph", text })
const box = (changes: Json = {}): Json => ({ type: "box", label: "Retenir", paragraphs: ["Un texte."], ...changes })
const table = (headers: unknown, rows: unknown): Json => ({ type: "table", headers, rows })

const errors = (blocks: unknown) => StatementBlocks.errors(blocks).map(({ position, reason, detail }) => [position, reason, detail])
const reasons = (blocks: unknown) => StatementBlocks.errors(blocks).map(({ reason }) => reason)

describe("accepte", () => {
  it.each<[string, unknown]>([
    ["un sujet absent", null],
    ["un sujet vide", []],
    ["dix blocs", times(10, () => paragraph())],
    [
      "un encadré et un tableau",
      [
        { type: "box", label: "Voir de près et de loin", paragraphs: ["Un texte."] },
        {
          ...table(
            ["a", "b", "c", "d"],
            ["1234", "5678"].map((row) => [...row]),
          ),
          caption: "Mesures",
        },
      ],
    ],
    ["un encadré au ton connu", [box({ tone: "remember" })]],
    ["une cellule vide", [table(["a", "b"], [["1", ""]])]],
  ])("%s", (_, blocks) => expect(errors(blocks)).toEqual([]))
})

describe("refuse", () => {
  it.each<[string, unknown, string]>([
    ["onze blocs", times(11, () => paragraph()), "too_many"],
    ["onze blocs inconnus : seul leur nombre est signalé", times(11, () => ({ type: "iframe" })), "too_many"],
    ["du HTML", [paragraph("<script>x</script>")], "html_forbidden"],
    ["un lien", [paragraph("http://x.fr")], "url_forbidden"],
    ["un texte", "paragraph", "wrong_type"],
    ["une liste de textes", ["paragraph"], "wrong_type"],
    ["une clé inconnue", [{ ...paragraph("x"), extra: 1 }], "unknown_key"],
    ["une formule ouverte", [paragraph("$x")], "unbalanced_math"],
    [
      "un sujet trop lourd",
      times(10, () =>
        table(
          times(8, () => "h"),
          times(30, () => times(8, () => "a".repeat(2000))),
        ),
      ),
      "too_large",
    ],
  ])("%s", (_, blocks, reason) => expect(reasons(blocks)).toEqual([reason]))

  it("une clé absente et un tableau de mauvaise taille", () => {
    expect(reasons([{ type: "paragraph" }])).toContain("missing_key")
    expect(reasons([table(["a", "b"], [["1"]])])).toContain("wrong_size")
  })

  it.each(["steps", "figure", "media", "exercise", "practice", "writing", "simple", "inconnu"])(
    "un bloc %s, hors paragraph, box et table",
    (type) => expect(errors([{ type, text: "x" }])).toEqual([[1, "unknown_type", type]]),
  )

  it("chaque type inconnu à sa position, tronqué à 40 caractères", () => {
    expect(errors([{ type: "iframe" }, paragraph("x"), { type: "script" }])).toEqual([
      [1, "unknown_type", "iframe"],
      [3, "unknown_type", "script"],
    ])
    expect(errors([{ type: "a".repeat(100) }])).toEqual([[1, "unknown_type", "a".repeat(40)]])
  })

  it("ce qui ne s'écrit pas en JSON, sans lever", () => expect(errors([paragraph(Number.NaN)])).toEqual([[null, "wrong_type", "json"]]))

  it.each<[string, unknown, string]>([
    ["vide", "   ", "blank"],
    ["trop long", "a".repeat(2001), "too_long"],
    ["aux marques [[ ]]", "voir [[x]]", "malformed_mark"],
    ["qui n'en est pas un", 12, "wrong_type"],
  ])("un texte %s, à sa position", (_, text, reason) => expect(errors([paragraph("ok"), paragraph(text)])).toEqual([[2, reason, "text"]]))

  it.each<[string, Json, string, string]>([
    ["un ton inconnu", { tone: "danger" }, "invalid_value", "tone"],
    ["des paragraphes en texte", { paragraphs: "Un texte." }, "wrong_type", "paragraphs"],
    ["aucun paragraphe", { paragraphs: [] }, "blank", "paragraphs"],
    ["onze paragraphes", { paragraphs: times(11, () => "Un texte.") }, "too_many", "paragraphs"],
  ])("un encadré avec %s", (_, changes, reason, detail) => expect(errors([box(changes)])).toEqual([[1, reason, detail]]))

  it.each<[string, unknown, unknown, string, string]>([
    ["des en-têtes en texte", "a", [["1"]], "wrong_type", "headers"],
    ["des lignes en texte", ["a"], "1", "wrong_type", "rows"],
    ["une ligne en texte", ["a"], ["1"], "wrong_type", "rows"],
    ["une ligne vide", ["a"], [[]], "blank", "rows"],
  ])("un tableau avec %s", (_, headers, rows, reason, detail) => expect(errors([table(headers, rows)])).toEqual([[1, reason, detail]]))
})
