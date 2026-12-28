import { expect, test } from "vitest"
import type { StudyRoomVerdict } from "../../../src/classroom/entities/study-room-grading.ts"
import { StudyRoomScoring } from "../../../src/classroom/entities/study-room-scoring.ts"

const shares = (count: number) => Object.values(StudyRoomScoring.manualScale(Array.from({ length: count }, (_, index) => `q${index + 1}`)))
const total = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0)

test.each([
  [0, []],
  [1, [20]],
  [2, [10, 10]],
  [3, [6.5, 6.5, 7]],
  [4, [5, 5, 5, 5]],
  [7, [2.5, 2.5, 3, 3, 3, 3, 3]],
  [20, Array(20).fill(1)],
])("vingt points entre %i questions, par demi-points, le reste aux dernières", (count, expected) => {
  expect(shares(count)).toEqual(expected)
})

test("le barème garde la clé de chaque question", () => {
  expect(StudyRoomScoring.manualScale(["q1", "q2", "q3"])).toEqual({ q1: 6.5, q2: 6.5, q3: 7 })
})

test("de 1 à 100 questions : des parts positives, un total de vingt, aucune question ne porte tout le reste", () => {
  for (let count = 1; count <= 100; count++) {
    const given = shares(count)
    expect(Math.min(...given), `${count} questions`).toBeGreaterThan(0)
    expect(total(given), `${count} questions`).toBeCloseTo(20, 9)
    expect(Math.max(...given) - Math.min(...given), `${count} questions`).toBeLessThanOrEqual(count > 40 ? 0.01 + 1e-9 : 0.5)
  }
  expect([0, 1, 20].map((index) => shares(21)[index])).toEqual([0.5, 0.5, 1])
  expect(total(shares(21))).toBe(20)
})

test("un sujet automatique ne partage les vingt points qu'entre les questions qui se corrigent seules", () => {
  const questions = [
    { key: "q1", input: "choice_one", points: 3 },
    { key: "q2", input: "long_text", points: 5 },
    { key: "q3", input: "choice_one", points: 1 },
  ]
  expect(StudyRoomScoring.autoScale(questions, { q1: { correct: ["a"] }, q3: { correct: ["b"] } })).toEqual({ q1: 10, q3: 10 })
})

const scale = { q1: 6.5, q2: 6.5, q3: 7 }
test.each<[Record<string, StudyRoomVerdict>, number | null]>([
  [{}, null],
  [{ q1: "correct", q2: "wrong", q3: "correct" }, 13.5],
  [{ q1: "wrong", q2: "blank" }, 0],
  [{ q1: "correct", q2: "correct", q3: "correct" }, 20],
])("la note de %j est %s", (verdicts, expected) => {
  expect(StudyRoomScoring.mark(scale, verdicts)).toBe(expected)
})

test("une copie juste en tout vaut exactement vingt, quel que soit le nombre de questions", () => {
  for (const count of [41, 43, 60, 97]) {
    const keys = Array.from({ length: count }, (_, index) => `q${index + 1}`)
    const verdicts = Object.fromEntries(keys.map((key) => [key, "correct" as const]))
    expect(StudyRoomScoring.mark(StudyRoomScoring.manualScale(keys), verdicts), `${count} questions`).toBe(20)
  }
})

test("le classement : note décroissante, les ex aequo partagent un rang, sans note en dernier", () => {
  const row = (name: string, mark: number | null, own = false) => ({ name, mark, own })
  const rows = [row("Bintou T.", 12), row("Awa", 15.5, true), row("Kofi K.", null), row("Yao B.", 12), row("Mia D.", 9)]
  expect(StudyRoomScoring.rank(rows).map(({ rank, name, own }) => [rank, name, own])).toEqual([
    [1, "Awa", true],
    [2, "Bintou T.", false],
    [2, "Yao B.", false],
    [4, "Mia D.", false],
    [null, "Kofi K.", false],
  ])
  expect(StudyRoomScoring.rank([])).toEqual([])
  expect(StudyRoomScoring.rank([row("Zoé", null), row("Abel", null), row("Mia", 0)]).map(({ rank, name }) => [rank, name])).toEqual([
    [1, "Mia"],
    [null, "Abel"],
    [null, "Zoé"],
  ])
})
