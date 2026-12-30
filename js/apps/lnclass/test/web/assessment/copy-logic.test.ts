// @vitest-environment happy-dom
import { expect, it } from "vitest"
import { blankSegments, splitAtBlank } from "#web/screens/assessment/blanks-helper.ts"
import { answersIn, draftOf, emptyQuestions, parseDraft } from "#web/screens/assessment/copy-sheet.ts"
import { type MatchingState, pairsFrom, pickLeft, pickRight } from "#web/screens/assessment/use-matching.ts"
import { isReadableNumber, toggleSign } from "#web/screens/assessment/use-numeric.ts"
import { moveStep, orderFrom } from "#web/screens/assessment/use-ordering.ts"

const text = (value: string) => ["text", value]
const blank = (index: number) => ["blank", index]

it.each([
  ["AN (cm) = ___   MN (cm) = ___", [text("AN (cm) = "), blank(0), text("   MN (cm) = "), blank(1)]],
  ["Calcule 2 + 2.", [text("Calcule 2 + 2.")]],
  ["___ est ______ fin", [blank(0), text(" est "), blank(1), blank(2), text(" fin")]],
  ["___", [blank(0)]],
  ["", []],
  [null, []],
])("les cases d'un énoncé, numérotées depuis 0, sans texte vide : %j", (content, segments) => {
  expect(blankSegments(content)).toEqual(segments)
})

it("la phrase avant et après sa première case ; sans case, tout est avant", () => {
  expect(splitAtBlank("Les points sont ___.")).toEqual({ before: "Les points sont ", after: "." })
  expect(splitAtBlank("Un point ___")).toEqual({ before: "Un point ", after: "" })
  expect(splitAtBlank("Sans case")).toEqual({ before: "Sans case", after: null })
})

const sheet = (html: string): HTMLElement => {
  const root = document.createElement("form")
  root.innerHTML = html
  return root
}
const answer = (number: number, field: string) => `name="copy[answers][${number}][${field}]${field === "display_order" ? "[]" : ""}"`

it("le brouillon garde les cases cochées, les listes entières et les cases d'une phrase ; il se relit en réponses", () => {
  const root = sheet(`
    <input type="hidden" name="autre" value="x">
    <input type="radio" ${answer(1, "display_order")} value="0"><input type="radio" ${answer(1, "display_order")} value="1" checked>
    <select ${answer(2, "display_order")}><option value="" selected></option></select>
    <select ${answer(2, "display_order")}><option value="2" selected></option></select>
    <input name="copy[answers][3][blanks][0]" value="4,8"><input name="copy[answers][3][blanks][1]" value="">
    <textarea ${answer(4, "response_text")}>Non, car…</textarea>`)
  const draft = parseDraft(JSON.stringify(draftOf(root)))
  expect(draft && answersIn(draft)).toEqual({
    1: { display_order: ["1"] },
    // La première droite n'est pas choisie : sa place vide reste.
    2: { display_order: ["", "2"] },
    3: { blanks: { 0: "4,8", 1: "" } },
    4: { response_text: "Non, car…" },
  })
})

it.each([null, "", "{", "[]", "3", "null"])("un brouillon absent ou abîmé (%j) vaut « rien de gardé »", (kept) => {
  expect(parseDraft(kept)).toBeNull()
})

it("une valeur gardée d'une forme inattendue ne passe pas", () => {
  expect(parseDraft('{"a":["x",3],"b":"y"}')).toEqual({ a: ["x", ""] })
})

const box = (checked: boolean) => `<input type="checkbox" ${answer(1, "display_order")} ${checked ? "checked" : ""}>`
const blankInput = (at: number, value: string) => `<input name="copy[answers][1][blanks][${at}]" value="${value}">`
it.each([
  ["aucun bouton radio choisi", `<input type="radio" ${answer(1, "display_order")}>`, false],
  ["un bouton radio choisi", `<input type="radio" ${answer(1, "display_order")} checked>`, true],
  ["une case sur les 2 attendues", `<div data-expected-count="2">${box(true)}${box(false)}${box(false)}</div>`, false],
  ["2 cases sur les 2 attendues", `<div data-expected-count="2">${box(true)}${box(true)}${box(false)}</div>`, true],
  ["3 cases pour 2 attendues", `<div data-expected-count="2">${box(true)}${box(true)}${box(true)}</div>`, false],
  ["une phrase à moitié remplie", blankInput(0, "4,8") + blankInput(1, " "), false],
  ["une phrase remplie", blankInput(0, "4,8") + blankInput(1, "3"), true],
])("une question est répondue quand sa saisie est complète : %s", (_title, html, answered) => {
  expect(emptyQuestions(sheet(`<div data-counted="">${html}</div>`))).toHaveLength(answered ? 0 : 1)
  // Rédigée ou sur le cahier : elle ne compte jamais.
  expect(emptyQuestions(sheet(`<div>${html}</div>`))).toHaveLength(0)
})

it.each([
  ["", true],
  ["-3,5", true],
  ["−3.5", true],
  ["12 500", true],
  ["12 500", true],
  ["8 cm", false],
  ["3,", false],
  ["1,2,3", false],
  ["environ 4", false],
])("un nombre lisible : « %s » → %s", (typed, readable) => {
  expect(isReadableNumber(typed)).toBe(readable)
})

it.each([
  ["2", "-2"],
  ["-2", "2"],
  ["−2", "2"],
  ["", "-"],
])("« ± » : « %s » devient « %s »", (typed, flipped) => {
  expect(toggleSign(typed)).toBe(flipped)
})

const linked = (...pairs: [number, number][]): MatchingState => ({ pairs: new Map(pairs), active: null })
it("relier : la gauche attend sa droite, une droite prise quitte son ancienne paire, une gauche reliée se délie", () => {
  const waiting = pickLeft(linked([0, 2]), 1)
  expect(waiting).toEqual({ pairs: new Map([[0, 2]]), active: 1 })
  expect(pickLeft(waiting, 1).active).toBeNull()
  expect(pickRight(waiting, 0)).toEqual(linked([0, 2], [1, 0]))
  expect(pickRight(waiting, 2)).toEqual(linked([1, 2]))
  expect(pickLeft(linked([0, 2], [1, 0]), 0)).toEqual(linked([1, 0]))
  expect(pickRight(linked([0, 2]), 2)).toEqual(linked())
})

it("les paires d'un brouillon : une place vide ou une droite inconnue n'est pas reliée", () => {
  expect([...pairsFrom(["", "2", "9"], [0, 1, 2])]).toEqual([[1, 2]])
})

it.each([
  [
    ["2", "0", "1"],
    [2, 0, 1],
  ],
  [
    ["2", "2", "1"],
    [1, 0, 2],
  ],
  [
    ["2", "0"],
    [1, 0, 2],
  ],
  [
    ["2", "0", "7"],
    [1, 0, 2],
  ],
  [[], [1, 0, 2]],
])("l'ordre gardé %j vaut s'il range chaque étape une fois, sinon l'ordre de départ", (kept, order) => {
  expect(orderFrom(kept, [1, 0, 2])).toEqual(order)
})

it("une étape monte ou descend d'une place, jamais au-delà du bout", () => {
  expect(moveStep([1, 0, 2], 1, -1)).toEqual([0, 1, 2])
  expect(moveStep([1, 0, 2], 1, 1)).toEqual([1, 2, 0])
  expect([moveStep([1, 0, 2], 0, -1), moveStep([1, 0, 2], 2, 1)]).toEqual([null, null])
})
