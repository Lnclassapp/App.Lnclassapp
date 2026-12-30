import { describe, expect, test } from "vitest"
import { type BadgeLevel, Grading, type Share } from "../../../src/assessment/entities/grading.ts"
import { QuestionAttempt } from "../../../src/assessment/entities/question-attempt.ts"
import { inBlanks, questionOf } from "./helpers.ts"

const { badgeFor, gradeOn20, pointsPercent, scorePercent } = Grading

describe("notes et badges", () => {
  // ADR-0106 : la note affichée sur 20 décide. Tout exercice traité donne au moins Bronze, même à 0 %.
  test.each<[number, BadgeLevel]>([
    [0, "bronze"],
    [47, "bronze"],
    [48, "bronze"],
    [67, "bronze"],
    [68, "silver"],
    [77, "silver"],
    [78, "gold"],
    [97, "gold"],
    [99, "gold"],
    [100, "diamond"],
  ])("badge aux bornes des paliers : %i %% → %s", (score, badge) => {
    expect(badgeFor(score)).toBe(badge)
  })

  test("reaches compare les notes sur 20 : chaque seuil est atteint à sa borne, pas un point avant", () => {
    for (const [threshold, below, at] of [
      [Grading.PASS_THRESHOLD, 47, 48],
      [Grading.MASTERY_THRESHOLD, 67, 68],
      [Grading.GOLD_THRESHOLD, 77, 78],
    ] as const) {
      expect([Grading.reaches(below, threshold), Grading.reaches(at, threshold)]).toEqual([false, true])
      expect(gradeOn20(at)).toBe(gradeOn20(threshold))
    }
    expect(Grading.reaches(100, Grading.PERFECT_THRESHOLD)).toBe(true)
    expect(Grading.reaches(0, Grading.PASS_THRESHOLD)).toBe(false)
  })

  test("le Diamant est le sans-faute, pas une note : 98 % s'affiche 20/20 sans Diamant", () => {
    expect([98, 99, 100].map(gradeOn20)).toEqual([20, 20, 20])
    expect([98, 99, 100].map(Grading.isPerfect)).toEqual([false, false, true])
    expect([98, 99, 100].map(badgeFor)).toEqual(["gold", "gold", "diamond"])
  })

  test("9 bonnes réponses sur 10 donnent 90 et Or, jamais Diamant", () => {
    expect(scorePercent({ correct: 9, total: 10 })).toBe(90)
    expect(badgeFor(90)).toBe("gold")
  })

  // UDR enseignant §3.2 (CA-G3) et PRD §3 : aucun exercice médaillé → « Pas encore » (null), quelles que soient les notes.
  test.each<[number[], boolean, boolean, BadgeLevel | null]>([
    [[100], true, true, "diamond"],
    [[100, 100, 100], true, true, "diamond"],
    [[100, 98], false, true, "gold"],
    [[78], false, true, "gold"],
    [[90, 70], false, true, "gold"],
    [[77], false, true, "silver"],
    [[68], false, true, "silver"],
    [[70], false, true, "silver"],
    [[67], false, true, "bronze"],
    [[48], false, true, "bronze"],
    [[60, 40], false, true, "bronze"],
    [[], false, false, null],
    [[0], false, false, null],
    [[70], false, false, null],
    [[100], true, false, null],
    [[], false, true, "bronze"],
    [[30], false, true, "bronze"],
    [[0, 40], false, true, "bronze"],
    [[47], false, true, "bronze"],
  ])("badge de classe : notes %j, sans faute %s, médaille %s → %s", (scores, allPerfect, hasMedal, badge) => {
    expect(Grading.classBadgeFor({ scores, allPerfect, hasMedal })).toBe(badge)
  })

  test("médaille d'une copie : le palier du score si elle en gagne une, rien sinon", () => {
    expect([0, 100].map((score) => Grading.sessionMedal(score, { earned: false }))).toEqual([null, null])
    expect([0, 47, 80].map((score) => Grading.sessionMedal(score, { earned: true }))).toEqual(["bronze", "bronze", "gold"])
  })

  // UDR-0205 : sous 10/20, au moins la moitié des questions répondues ; dès 10/20 affiché, une réponse suffit.
  test("une copie presque vide ne gagne rien, sauf si elle atteint 10/20", () => {
    const earned = (score: number, answered: number, questionCount: number): boolean =>
      Grading.isMedalEarned(score, { answered, questionCount })

    expect([0, 4, 5, 10].map((answered) => earned(0, answered, 10))).toEqual([false, false, true, true])
    expect([2, 3].map((answered) => earned(0, answered, 5))).toEqual([false, true])
    expect([47, 48].map((score) => earned(score, 1, 10))).toEqual([false, true])
    expect(earned(100, 0, 10)).toBe(false)
  })

  test("le score est une division entière, arrondie vers le bas", () => {
    expect(scorePercent({ correct: 2, total: 3 })).toBe(66)
    expect(scorePercent({ correct: 0, total: 0 })).toBe(0)
  })

  // CA-11, CA-14 et CA-15 ; la réponse rédigée n'entre pas dans la liste.
  test.each<[string, (readonly [number, Share | boolean])[], number]>([
    [
      "4 points sur 6",
      [
        [1, true],
        [2, false],
        [3, true],
      ],
      66,
    ],
    [
      "tout juste",
      [
        [1.5, true],
        [0.5, true],
      ],
      100,
    ],
    [
      "tout faux",
      [
        [2, false],
        [0.5, false],
      ],
      0,
    ],
    [
      "un quart",
      [
        [0.5, true],
        [1.5, false],
      ],
      25,
    ],
    [
      "8 points sur 11",
      [
        [3, true],
        [5, true],
        [3, false],
      ],
      72,
    ],
    ["aucune question corrigée, jamais une division par zéro", [], 0],
    ["une case sur deux", [[2, [1, 2]]], 50],
    ["deux tiers", [[1, [2, 3]]], 66],
    ["un tiers", [[1, [1, 3]]], 33],
    [
      "3/9, un seul arrondi : 33 et non 99",
      [
        [1, [1, 3]],
        [1, [1, 3]],
        [1, [1, 3]],
      ],
      33,
    ],
    [
      "parts entières",
      [
        [0.5, [1, 1]],
        [1.5, [1, 1]],
      ],
      100,
    ],
    [
      "parts entières, comme les booléens",
      [
        [1, [1, 1]],
        [2, [0, 1]],
        [3, [1, 1]],
      ],
      66,
    ],
  ])("points, arrondi une fois vers le bas : %s", (_name, graded, percent) => {
    expect(pointsPercent(graded)).toBe(percent)
  })

  // CA-16 : un exercice existant, toutes ses questions à 1 point, garde exactement sa note.
  test("à 1 point la question, les points égalent l'ancien score, de 1 à 30 questions", () => {
    for (let total = 1; total <= 30; total++) {
      for (let correct = 0; correct <= total; correct++) {
        const graded = Array.from({ length: total }, (_, index) => [1, index < correct] as const)
        expect([correct, total, pointsPercent(graded)]).toEqual([correct, total, scorePercent({ correct, total })])
      }
    }
    expect(pointsPercent(Array.from({ length: 10 }, (_, index) => [1, index < 7] as const))).toBe(70)
  })

  test("note sur 20 et maîtrise, lues sur la note affichée", () => {
    expect([70, 66, 72, 100].map(gradeOn20)).toEqual([14, 13, 14, 20])
    expect([47, 48, 67, 68, 70].map(Grading.masteryFor)).toEqual(["struggling", "fragile", "fragile", "acquired", "acquired"])
  })

  test("un badge ne monte que vers un palier strictement supérieur", () => {
    expect(Grading.isUpgrade(null, "bronze")).toBe(true)
    expect(Grading.isUpgrade("bronze", "gold")).toBe(true)
    expect(Grading.isUpgrade("gold", "gold")).toBe(false)
    expect(Grading.isUpgrade("gold", "silver")).toBe(false)
    expect(Grading.isUpgrade("gold", null)).toBe(false)
  })

  // ADR cases §4 et §6 : une question rapporte points × cases justes / cases.
  test("part gagnée : une case vaut 1 ou 0, plusieurs cases les justes sur le total, 0 sans tentative", () => {
    const question = (blanks: number) => questionOf("numeric", inBlanks(...Array(blanks).fill(["1"])))
    const attempt = (correct: boolean, blankResults: boolean[] = []): QuestionAttempt =>
      new QuestionAttempt({ sessionId: 1, questionId: 1, selectedAnswerIds: [], correct, answeredAt: new Date(), blankResults })
    const value = ([numerator, denominator]: Share): number => numerator / denominator

    expect(value(Grading.share(question(1), attempt(true)))).toBe(1)
    expect(value(Grading.share(question(1), attempt(false)))).toBe(0)
    expect(value(Grading.share(question(1), null))).toBe(0)
    expect(Grading.share(question(3), attempt(false, [true, false, true]))).toEqual([2, 3])
    expect(value(Grading.share(question(3), attempt(true, [true, true, true])))).toBe(1)
    expect(value(Grading.share(question(3), attempt(false)))).toBe(0)
    expect(value(Grading.share(question(3), null))).toBe(0)
  })
})
