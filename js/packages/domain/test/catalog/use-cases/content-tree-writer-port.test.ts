import { describe, expect, it } from "vitest"
import { QuestionNode } from "../../../src/catalog/ports/content-tree-writer-port.ts"

const read = (changes: object = {}, position = 1) =>
  QuestionNode.fromImport({ content: " Question ? ", question_type: "single_choice", answers: [], ...changes }, { position })

describe("QuestionNode.fromImport", () => {
  it("une question de l'ancien format lit is_correct sur les choix, et nettoie chaque texte", () => {
    const answers = [
      { content: " a ", is_correct: true },
      { content: "b", is_correct: false },
    ]
    expect(read({ answers, explanation: " Parce que. " }, 3)).toMatchObject({
      position: 3,
      content: "Question ?",
      explanation: "Parce que.",
      answers: [
        { position: 1, content: "a", correct: true },
        { position: 2, content: "b", correct: false },
      ],
    })
  })

  it("une question du schéma lit correct, qui l'emporte sur is_correct", () => {
    const { answers } = read({ answers: [{ content: "a", correct: false, is_correct: true }, { content: "b" }] })
    expect(answers.map(({ correct }) => correct)).toEqual([false, false])
  })

  it("hors choix, chaque élément est juste, et match est le côté droit d'une paire", () => {
    const { answers } = read({
      question_type: "matching",
      answers: [
        { content: "a", match: " 1 " },
        { content: "b", match: " " },
      ],
    })
    expect(answers.map(({ correct, matchContent }) => [correct, matchContent])).toEqual([
      [true, "1"],
      [true, null],
    ])
  })

  it("tolérance, points, description d'image, unité, amorce et critères sont portés, nettoyés", () => {
    const node = read({
      question_type: "numeric",
      answers: [{ content: "4,5" }],
      tolerance: 0.25,
      points: 2.5,
      image: { description: "  Un   schéma \n du  cœur " },
      unit: " cm ",
      starter: " Je pense ",
      criteria: [" clarté ", " ", "rigueur"],
    })
    expect(node).toMatchObject({
      numericTolerance: 0.25,
      points: 2.5,
      imageDescription: "Un schéma du cœur",
      unit: "cm",
      starter: "Je pense",
      criteria: ["clarté", "rigueur"],
    })
  })

  it("sans ces clés, la question prend les valeurs par défaut", () => {
    expect(read()).toMatchObject({
      numericTolerance: null,
      points: 1,
      unit: null,
      starter: null,
      imageDescription: null,
      criteria: [],
      explanation: null,
    })
  })
})
