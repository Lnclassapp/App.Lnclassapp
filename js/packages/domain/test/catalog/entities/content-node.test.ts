import { describe, expect, it } from "vitest"
import { ContentNode } from "../../../src/catalog/entities/content-node.ts"
import type { ImportError } from "../../../src/catalog/entities/import-error.ts"
import { type Json, rawFigure, rawNotion, taxonomy, times, without } from "./fixtures.ts"

const lookup = taxonomy()
const answers = (...flags: boolean[]) => flags.map((correct) => ({ content: "p", is_correct: correct }))
const question = (changes: Json = {}): Json => ({
  content: "Question ?",
  question_type: "single_choice",
  answers: answers(true, false),
  ...changes,
})
const exercise = (changes: Json = {}): Json => ({ title: "Mitose", exercise_type: "fixation", questions: [question()], ...changes })

const codes = (errors: ImportError[]) => errors.map(({ path, code }) => [path, code])
const paramsOf = (errors: ImportError[]) => errors[0]?.params
const ofExercise = (hash: unknown, path = "e") => ContentNode.validateExercise(hash, { path })
const ofQuestion = (changes: Json) => ofExercise(exercise({ questions: [question(changes)] }))
const ofLesson = (hash: unknown) => ContentNode.validateLesson(hash, { path: "l", lookup })
const lesson = (changes: Json = {}): Json => ({ name: "Racines", level_name: "Tle", material_name: "Physique-Chimie", ...changes })

describe("un exercice", () => {
  it("a au moins une question, cohérente (ADR-0039)", () => {
    const valid = [
      question({ question_type: "true_false" }),
      question({ question_type: "multiple_correct_2", answers: answers(true, true, false) }),
    ]
    expect(ofExercise(exercise({ questions: valid }))).toEqual([])
    expect(codes(ofExercise(exercise({ questions: null })))).toEqual([["e.questions", "blank"]])

    const errors = ofExercise(
      exercise({
        questions: [
          question({ question_type: "true_false", answers: answers(true, false, false) }),
          question({ question_type: "essay" }),
          {
            question_type: "single_choice",
            answers: [
              { content: "", correct: true },
              { content: "b", correct: false },
            ],
          },
        ],
      }),
      "exercises[1]",
    )
    expect(codes(errors)).toEqual([
      ["exercises[1].questions[0].answers", "question_structure"],
      ["exercises[1].questions[1].question_type", "invalid_value"],
      ["exercises[1].questions[2].content", "blank"],
      ["exercises[1].questions[2].answers[0].content", "blank"],
    ])
    expect(paramsOf(errors)).toEqual({ rule: "true_false_needs_two_answers" })
  })

  it("refuse un type inconnu et nomme la valeur", () => {
    const errors = ofExercise(exercise({ exercise_type: "devoir" }))
    expect(codes(errors)).toEqual([["e.exercise_type", "invalid_value"]])
    expect(paramsOf(errors)).toEqual({ value: "devoir" })
  })

  it("un nœud qui n'est pas un objet est une erreur de schéma", () => {
    expect(codes(ofExercise([]))).toEqual([["e", "schema"]])
    expect(codes(ofExercise(exercise({ questions: ["q", question({ answers: ["a"] })] })))).toEqual([
      ["e.questions[0]", "schema"],
      ["e.questions[1].answers", "schema"],
    ])
  })

  it("en v3 : une question qui n'est pas un objet est signalée une fois", () => {
    expect(codes(ContentNode.validateExerciseV3(null, { path: "e" }))).toEqual([["e", "schema"]])
    const questions = [...times(5, () => question({ explanation: "a".repeat(25) })), "q"]
    expect(codes(ContentNode.validateExerciseV3(exercise({ questions }), { path: "e" }))).toEqual([["e.questions[5]", "schema"]])
  })

  it("le sujet en blocs : forme de la liste, type inconnu, règle d'un bloc", () => {
    const errors = (blocks: unknown) => ofExercise(exercise({ statement_blocks: blocks }))
    expect(errors(null)).toEqual([])
    expect(codes(errors("paragraph"))).toEqual([["e.statement_blocks", "schema"]])
    expect(codes(errors([{ type: "iframe" }]))).toEqual([["e.statement_blocks[0].type", "invalid_value"]])
    expect(paramsOf(errors([{ type: "iframe" }]))).toEqual({ value: "iframe" })

    const bad = errors([
      { type: "paragraph", text: "ok" },
      { type: "paragraph", text: "<b>x</b>" },
    ])
    expect(codes(bad)).toEqual([["e.statement_blocks[1]", "invalid_value"]])
    expect(paramsOf(bad)).toEqual({ value: "html_forbidden : text" })
  })
})

describe("une question", () => {
  const NUMERIC = { question_type: "numeric", answers: [{ content: "4,5", correct: true }] }
  const withBlank = (blank: unknown) => [
    { content: "p", is_correct: true, blank },
    { content: "q", is_correct: false },
  ]

  it.each<[string, Json]>([
    ["points et unité d'un chiffré", { ...NUMERIC, points: 2, unit: "cm" }],
    [
      "amorce et critères d'un rédigé",
      { question_type: "written", answers: [], explanation: "Un corrigé type assez long.", starter: "Je pense que", criteria: ["clarté"] },
    ],
    ["indice", { hint: "Pense au rapport de proportionnalité." }],
    ["image absente", { image: null }],
    ["image décrite", { image: { description: "Un schéma de la cellule" } }],
    ["marge nulle hors chiffré", { tolerance: null }],
    ["marge d'un chiffré", { ...NUMERIC, tolerance: 0.5, points: 2 }],
    [
      "côté droit d'un relier",
      {
        question_type: "matching",
        answers: ["a", "b", "c"].map((content, index) => ({ content, match: String(index + 1), correct: true })),
      },
    ],
  ])("acceptée : %s", (_, changes) => expect(ofQuestion(changes)).toEqual([]))

  it.each<[string, Json, string[][]]>([
    ["points en texte", { points: "deux" }, [["points", "schema"]]],
    ["points infinis", { points: Number.POSITIVE_INFINITY }, [["points", "schema"]]],
    [
      "unité et amorce mal typées",
      { unit: 5, starter: ["x"] },
      [
        ["unit", "schema"],
        ["starter", "schema"],
      ],
    ],
    ["critères en texte", { criteria: "clarté" }, [["criteria", "schema"]]],
    ["critère qui n'est pas un texte", { criteria: [1] }, [["criteria", "schema"]]],
    ["indice de 501 caractères", { hint: "a".repeat(501) }, [["hint", "too_long"]]],
    ["indice qui n'est pas un texte", { hint: 3 }, [["hint", "schema"]]],
    ["case 6", { answers: withBlank(6) }, [["answers[0].blank", "invalid_value"]]],
    ["case en texte", { answers: withBlank("a") }, [["answers[0].blank", "schema"]]],
    ["description d'image faite d'espaces", { image: { description: "   " } }, [["image.description", "blank"]]],
  ])("refusée : %s", (_, changes, expected) =>
    expect(codes(ofQuestion(changes))).toEqual(expected.map(([path, code]) => [`e.questions[0].${path}`, code])),
  )

  it("tolerance et match sont refusés hors de leur type de question", () => {
    expect(codes(ofQuestion({ tolerance: 0.5 }))).toEqual([["e.questions[0].tolerance", "question_structure"]])
    expect(paramsOf(ofQuestion({ tolerance: 0.5 }))).toEqual({ rule: "tolerance_not_allowed" })

    const misplaced = ofQuestion({
      answers: [
        { content: "a", match: "1", is_correct: true },
        { content: "b", is_correct: false },
      ],
    })
    expect(codes(misplaced)).toEqual([["e.questions[0].answers[0].match", "question_structure"]])
    expect(paramsOf(misplaced)).toEqual({ rule: "match_not_allowed" })
  })
})

describe("une leçon", () => {
  it("nom obligatoire, sous-titre facultatif, niveau, matière et série du référentiel", () => {
    expect(codes(ofLesson("x"))).toEqual([["l", "schema"]])
    expect(ofLesson(lesson())).toEqual([])
    expect(ofLesson(lesson({ subtitle: "  ", series_name: "D" }))).toEqual([])
    expect(codes(ofLesson(lesson({ subtitle: "a".repeat(500) })))).toEqual([["l.subtitle", "too_long"]])
    expect(codes(ofLesson({ name: " " }))).toEqual([
      ["l.name", "blank"],
      ["l.level_name", "unknown_level"],
      ["l.material_name", "unknown_material"],
    ])
  })

  it("une série facultative doit exister et être liée au niveau", () => {
    const errors = (level: string, series: string) => ofLesson(lesson({ level_name: level, series_name: series }))
    expect(errors("Tle", "D")).toEqual([])
    expect(codes(errors("Tle", "Z9"))).toEqual([["l.series_name", "unknown_series"]])
    expect(paramsOf(errors("Tle", "Z9"))).toEqual({ value: "Z9" })
    expect(codes(errors("3ème", "D"))).toEqual([["l.series_name", "series_not_allowed"]])
    expect(paramsOf(errors("3ème", "D"))).toEqual({ value: "D" })
    expect(codes(errors("CM2", "D"))).toEqual([["l.level_name", "unknown_level"]])
  })

  it("ses figures : liste, objets valides, clés uniques", () => {
    const figure = rawFigure()
    for (const valid of [null, "x", [figure]]) expect(ContentNode.validateFigures(valid, "c")).toEqual([])
    expect(codes(ContentNode.validateFigures([figure, "x"], "c"))).toEqual([["c.figures[1]", "figure_invalid"]])
    expect(codes(ContentNode.validateFigures([figure, figure], "c"))).toEqual([["c.figures[1].key", "figure_invalid"]])
    expect(paramsOf(ContentNode.validateFigures([figure, figure], "c"))).toEqual({ param: "key" })
    expect(codes(ContentNode.validateFigures([rawFigure({ description: "court" })], "c"))).toEqual([
      ["c.figures[0].description", "figure_invalid"],
    ])
  })

  it("une figure citée doit être dans la leçon", () => {
    for (const [key, keys] of [
      [null, []],
      ["", []],
      ["a", ["a"]],
    ] as const)
      expect(ContentNode.validateFigureCitation(key, keys, "p")).toEqual([])
    expect(codes(ContentNode.validateFigureCitation("b", ["a"], "p"))).toEqual([["p", "figure_missing"]])
    expect(paramsOf(ContentNode.validateFigureCitation("b", ["a"], "p"))).toEqual({ key: "b" })
  })
})

describe("une notion", () => {
  const ofNotion = (hash: unknown) => codes(ContentNode.validateNotion(hash, { path: "n" }))

  it("qui n'est pas un objet est une erreur de schéma", () => {
    expect(ofNotion([])).toEqual([["n", "schema"]])
    expect(ofNotion(without(rawNotion({ name: " " }), "figure"))).toEqual([["n.name", "blank"]])
  })

  it("un entraînement qui n'est pas une table est refusé à l'endroit de l'entraînement", () =>
    expect(ofNotion(rawNotion({ practice: "x" }))).toEqual([["n.practice", "schema"]]))
})
