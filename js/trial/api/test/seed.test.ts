import { gradeCopy } from "@lnclass/grader"
import { describe, expect, it } from "vitest"
import { ACCOUNTS, LESSONS } from "../src/seed/content.ts"
import { countFormulas, withMath } from "../src/seed/math.ts"
import { vectorsSource } from "../src/seed/vectors.ts"
import { perfectAnswers } from "./support.ts"

const AUTO_GRADED = ["choice", "fill_blank", "matching", "numeric", "ordering", "select"]
const exercises = LESSONS.map((lesson) => lesson.exercise)

describe("contenu", () => {
  it("propose trois leçons et deux élèves", () => {
    expect(LESSONS).toHaveLength(3)
    expect(ACCOUNTS).toHaveLength(2)
  })

  it("a une leçon riche en formules, avec un tableau et une figure", () => {
    expect(countFormulas(vectorsSource)).toBeGreaterThanOrEqual(12)
    expect(vectorsSource).toMatch(/<table>[\s\S]*<\/table>/)
    expect(vectorsSource).toMatch(/<figure>[\s\S]*<svg/)
    for (const command of ["frac", "sqrt", "overrightarrow"]) expect(vectorsSource).toContain(`\\${command}`)
  })

  it.each(exercises)("$public_id : tous les types corrigés, une seule rédaction, questions bien formées", ({ questions }) => {
    const kinds = questions.map((question) => question.kind)
    expect([...new Set(kinds)].sort()).toEqual([...AUTO_GRADED, "written"].sort())
    expect(kinds.filter((kind) => kind === "written")).toHaveLength(1)
    for (const question of questions) {
      const blanks = Math.max(0, ...question.answers.map((answer) => answer.blank)) + 1
      const markers = question.content.split("___").length - 1
      if (blanks > 1 || question.kind === "fill_blank") expect(markers).toBe(blanks)
      expect(question.explanation).toBeTruthy()
      const ranks = question.answers.map((_, rank) => rank)
      const isShuffled = ["choice", "select", "ordering", "matching"].includes(question.kind)
      expect([...question.display].sort()).toEqual(isShuffled ? ranks : [])
      if (["ordering", "matching"].includes(question.kind)) expect(question.display).not.toEqual(ranks)
      for (const answer of question.answers) expect(answer.content + (answer.match_content ?? "")).not.toMatch(/[<>&$\\]/)
    }
  })

  it.each(exercises)("$public_id : tout juste vaut 100, une copie vide vaut 0", ({ questions }) => {
    const answers = perfectAnswers({ questions })
    expect(gradeCopy(questions, answers).percent).toBe(100)
    expect(gradeCopy(questions, {}).percent).toBe(0)
    for (const { id, kind } of questions.filter((question) => question.kind !== "written")) {
      expect(gradeCopy(questions, { ...answers, [id]: {} }).percent, `${id} ${kind} compte dans la note`).toBeLessThan(100)
    }
  })

  it("ne laisse aucune formule brute et a des identifiants uniques", () => {
    const html = LESSONS.map((lesson) => lesson.html + lesson.exercise.questions.map((q) => q.content + q.explanation).join("")).join("")
    expect(html).not.toContain("$")
    expect(html).not.toMatch(/katex-error|<script/)
    const ids = exercises.flatMap((exercise) => exercise.questions.map((question) => question.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it("a une figure avec un point à glisser, dont l'état de départ ne donne pas la réponse", () => {
    const figure = exercises[0]?.questions.find((question) => question.figure)?.figure
    expect(figure?.type).toBe("geometry")
    const points = figure?.spec.points as { id: string; x: number; y: number; draggable?: boolean }[]
    const [a, b, c, d] = points
    expect(points.filter((point) => point.draggable).map((point) => point.id)).toEqual(["D"])
    if (!a || !b || !c || !d) throw new Error("figure incomplète")
    expect([c.x + b.x - a.x, c.y + b.y - a.y]).toEqual([5, 4])
    expect([d.x, d.y]).not.toEqual([5, 4])
  })
})

// Recalculées ici sans lire le corrigé : une faute de frappe dans une réponse ferait perdre des points à tort.
describe("réponses recalculées", () => {
  const questions = exercises.flatMap((exercise) => exercise.questions)
  const answersOf = (id: number) => questions.find((question) => question.id === id)?.answers ?? []
  const right = (id: number) => answersOf(id).flatMap((answer) => (answer.correct ? [answer.content.replaceAll("−", "-")] : []))
  const coordinates = (text: string) =>
    [...text.replaceAll("−", "-").matchAll(/\((-?\d+) ; (-?\d+)\)/g)].map(([, x, y]) => [Number(x), Number(y)] as const)

  it("vecteurs : distance, coordonnées, colinéarité, milieux, parallélogramme", () => {
    expect(right(101)).toEqual([String(Math.hypot(5 - 2, 3 - -1))])
    expect(right(102)).toEqual([String(5 - -1), String(1 - 3)])
    for (const { content, correct } of answersOf(103)) {
      const [[x, y] = [0, 0]] = coordinates(content)
      expect(2 * y - -3 * x === 0, content).toBe(correct)
    }
    for (const { content, match_content } of answersOf(105)) {
      const [[ax, ay] = [0, 0], [bx, by] = [0, 0]] = coordinates(content)
      expect(coordinates(match_content ?? "")).toEqual([[(ax + bx) / 2, (ay + by) / 2]])
    }
    expect(right(107)).toEqual([String(3 + (1 - 0))])
  })

  it("Thalès : longueurs et rapports", () => {
    expect(right(203)).toEqual([String((12 * 2) / 8)])
    expect(right(204)).toEqual([((3 * 10) / 7).toFixed(1)])
    for (const { content, match_content } of answersOf(206)) {
      const [am = 0, ab = 1] = [...content.matchAll(/\d+/g)].map(Number)
      const [top = 0, bottom = 1] = (match_content ?? "").split("/").map(Number)
      expect(am * bottom, content).toBe(ab * top)
    }
  })

  it("poids : P = m × g", () => expect(right(304)).toEqual([String(50 * 10)]))
})

describe("formules", () => {
  it("refuse une formule fausse et n'exécute aucune commande de confiance", () => {
    expect(() => withMath(String.raw`$\frac{1$`)).toThrow()
    expect(withMath(String.raw`$\href{javascript:alert(1)}{x}$`)).not.toContain("<a ")
  })
})
