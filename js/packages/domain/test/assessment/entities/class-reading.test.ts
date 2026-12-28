import { describe, expect, test } from "vitest"
import { Appreciation, type QuestionOutcome } from "../../../src/assessment/entities/appreciation.ts"
import { ClassSuccess } from "../../../src/assessment/entities/class-success.ts"
import { Comprehension } from "../../../src/assessment/entities/comprehension.ts"
import { Grading } from "../../../src/assessment/entities/grading.ts"
import { NextStep, type NextStepKind } from "../../../src/assessment/entities/next-step.ts"

// ADR-0115, PRD §3 : lue sur la note sur 20 affichée ; « à revoir » nomme les questions corrigées automatiquement et fausses.
describe("appréciation", () => {
  const appreciation = (scorePercent: number, outcomes: QuestionOutcome[] = [], essentialName: string | null = null): Appreciation =>
    Appreciation.for({ scorePercent, outcomes, essentialName })

  // CA-08, et juste avant chaque seuil
  test.each([
    [100, 20, "very_good"],
    [80, 16, "very_good"],
    [79, 16, "very_good"],
    [78, 16, "very_good"],
    [77, 15, "good"],
    [75, 15, "good"],
    [60, 12, "good"],
    [58, 12, "good"],
    [57, 11, "fair"],
    [55, 11, "fair"],
    [50, 10, "fair"],
    [48, 10, "fair"],
    [47, 9, "needs_work"],
    [45, 9, "needs_work"],
    [0, 0, "needs_work"],
  ])("%i %% s'affiche %i/20 : %s", (score, grade, level) => {
    expect(appreciation(score)).toMatchObject({ grade, level })
  })

  // CA-09, CA-10
  test("exercice de notion : la notion et les questions en cause ; de toute la leçon : aucune notion", () => {
    const outcomes: QuestionOutcome[] = [
      [1, true, true],
      [2, true, false],
      [3, true, true],
      [4, true, false],
    ]
    const wanted = { weakNumbers: [2, 4], isReview: true }

    expect(appreciation(50, outcomes, "Calculer une longueur")).toMatchObject({
      ...wanted,
      scope: "essential",
      essentialName: "Calculer une longueur",
    })
    expect(appreciation(50, outcomes)).toMatchObject({ ...wanted, scope: "lesson", essentialName: null })
  })

  // CA-11
  test("sans faute rien à revoir ; une réponse rédigée ou le cahier n'est jamais en cause", () => {
    const written: QuestionOutcome[] = [
      [1, true, true],
      [2, false, false],
      [3, false, false],
    ]
    expect(appreciation(100, written)).toMatchObject({ weakNumbers: [], isReview: false })
    expect(appreciation(100, [[1, true, true]], "Calculer une longueur")).toMatchObject({
      level: "very_good",
      weakNumbers: [],
      isReview: false,
    })
  })

  test("une question sans réponse (fausse) est en cause, dans l'ordre des numéros", () => {
    const wrong = [10, 3, 1, 2].map((number): QuestionOutcome => [number, true, false])
    expect(appreciation(0, wrong).weakNumbers).toEqual([1, 2, 3, 10])
  })
})

// ADR-0079 §4.2 à §4.7, aux bornes
describe("compréhension d'un exercice assigné", () => {
  test("la catégorie d'un élève est la maîtrise de sa meilleure note", () => {
    expect([47, 48, 67, 68].map(Comprehension.categoryFor)).toEqual(["struggling", "fragile", "fragile", "acquired"])
  })

  test.each<[number[], string | null]>([
    [[30, 60, 90], "progress"],
    [[60, 60, 60], "stagnant"],
    [[30, 90, 40], "decline"],
    [[90, 40], "decline"],
    [[100, 100], "stable"],
    [[50, 59], "stagnant"],
    [[50, 60], "progress"],
    [[80, 90, 81], "progress"],
    [[80, 90, 80], "decline"],
    [[68, 68], "stable"],
    [[70, 70], "stable"],
    [[67, 67], "stagnant"],
    [[70], null],
    [[], null],
  ])("signe du progrès, avec une marge de 10 points : %j → %s", (scores, trend) => {
    expect(Comprehension.trendFor(scores)).toBe(trend)
  })

  test("la catégorie dominante est la plus nombreuse, la plus fragile à égalité, aucune sans élève", () => {
    expect(Comprehension.dominant({ acquired: 3, fragile: 3, struggling: 1 })).toBe("fragile")
    expect(Comprehension.dominant({ struggling: 2, fragile: 1, acquired: 2 })).toBe("struggling")
    expect(Comprehension.dominant({ acquired: 1 })).toBe("acquired")
    expect(Comprehension.dominant({ struggling: 0, fragile: 0, acquired: 0 })).toBeNull()
  })

  test("lecture fiable dès 5 élèves ; question à revoir sous 10/20, jamais sans tentative", () => {
    expect([4, 5].map(Comprehension.isReadable)).toEqual([false, true])
    expect([47, 48, 49, 50, null].map(Comprehension.isToRevisit)).toEqual([true, false, false, false, false])
  })

  test("les valeurs nommées, et l'ordre des élèves : d'abord qui a besoin de l'enseignant", () => {
    expect(Comprehension).toMatchObject({
      PROGRESS_MARGIN: 10,
      MIN_DONE_FOR_READING: 5,
      CATEGORIES: ["struggling", "fragile", "acquired"],
      TREND_ORDER: ["decline", "stagnant", null, "stable", "progress"],
    })
  })
})

// AS-23 (ADR-0097 §4.6, UDR-0109) : le premier cas vrai l'emporte.
describe("prochain geste", () => {
  type Reading = { done: number; pending?: number; dominant?: "acquired" | "fragile" | "struggling"; decline?: number }

  test.each<[string, Reading, NextStepKind | null]>([
    ["personne ne l'a fait", { done: 0, pending: 25 }, null],
    ["pas encore lisible, des élèves manquent", { done: 3, pending: 22 }, "remind"],
    ["4 faits ne se lisent pas encore, même en difficulté", { done: 4, pending: 1, dominant: "struggling" }, "remind"],
    ["pas lisible, tous l'ont fait", { done: 4 }, "look_at_each"],
    ["surtout en difficulté, malgré les baisses", { done: 5, dominant: "struggling", decline: 3 }, "revisit_notion"],
    ["5 faits se lisent", { done: 5, pending: 1, dominant: "struggling" }, "revisit_notion"],
    ["surtout fragile", { done: 12, pending: 3, dominant: "fragile" }, "revisit_questions"],
    ["acquis, avec des baisses", { done: 20, decline: 2 }, "watch_decline"],
    ["acquis, personne ne baisse ni ne manque", { done: 5 }, "move_on"],
    ["acquis, mais des élèves n'ont pas rendu", { done: 5, pending: 1 }, "chase"],
    ["on relance avant de surveiller les baisses", { done: 20, pending: 3, decline: 2 }, "chase"],
  ])("%s", (_name, { done, pending = 0, dominant = "acquired", decline = 0 }, step) => {
    expect(NextStep.for({ done, pending, readable: Comprehension.isReadable(done), dominant, decline })).toBe(step)
  })

  test("la question à nommer : la moins réussie, la première à égalité, jamais une sans réponse", () => {
    const rates = [[90, 65, 30], [90, 30, 30], [0, 50, 0], [null, 40, 80], [null, null], []]
    expect(rates.map(NextStep.weakestQuestion)).toEqual([3, 2, 1, 2, null, null])
  })
})

// suivi-classe-lecon, Lot B (CA-5, CA-6)
describe("réussite de la classe", () => {
  test.each<[string, number, [number, number[]][], number, boolean]>([
    [
      "un élève compte une fois, sur sa meilleure copie",
      3,
      [
        [1, [40, 70]],
        [2, [30]],
      ],
      1,
      true,
    ],
    [
      "le seuil est la note de passage affichée",
      3,
      [
        [1, [Grading.PASS_THRESHOLD]],
        [2, [20]],
        [3, [48]],
      ],
      2,
      true,
    ],
    ["sans copie, ce n'est pas fait", 3, [], 0, false],
    ["une copie sous le seuil est faite, pas réussie", 2, [[1, [10]]], 0, true],
  ])("%s", (_name, presentCount, scores, passedCount, isDone) => {
    const success = ClassSuccess.build({ exerciseId: "ex1", presentCount, scoresByStudent: new Map(scores) })
    expect(success).toMatchObject({ exerciseId: "ex1", presentCount, passedCount, isDone })
  })
})
