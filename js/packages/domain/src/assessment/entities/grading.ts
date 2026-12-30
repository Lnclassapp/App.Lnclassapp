import { Decimal } from "./decimal.ts"
import type { Question } from "./question.ts"
import type { QuestionAttempt } from "./question-attempt.ts"

const PASS_THRESHOLD = 50
const MASTERY_THRESHOLD = 70
const GOLD_THRESHOLD = 80
const PERFECT_THRESHOLD = 100
const BADGE_ORDER = ["bronze", "silver", "gold", "diamond"] as const
/** Les paliers qui se lisent sur la note affichée, du plus haut au plus bas : le Diamant n'en fait pas partie. */
const GRADED_LEVELS = ["gold", "silver", "bronze"] as const
const BADGE_THRESHOLDS = { bronze: PASS_THRESHOLD, silver: MASTERY_THRESHOLD, gold: GOLD_THRESHOLD, diamond: PERFECT_THRESHOLD } as const

export type BadgeLevel = (typeof BADGE_ORDER)[number]
export type Mastery = "acquired" | "fragile" | "struggling"
/** La part des points d'une question, de 0 à 1 : [numérateur, dénominateur], comme Rational en Ruby. */
export type Share = readonly [numerator: number, denominator: number]

const levelFor = (score: number): BadgeLevel => GRADED_LEVELS.find((level) => Grading.reaches(score, BADGE_THRESHOLDS[level])) ?? "bronze"

export const Grading = {
  PASS_THRESHOLD,
  MASTERY_THRESHOLD,
  GOLD_THRESHOLD,
  PERFECT_THRESHOLD,
  BADGE_THRESHOLDS,
  BADGE_ORDER,
  GRADED_LEVELS,

  /**
   * Ce que l'élève lit fait foi (ADR-0106) : un score atteint un seuil quand sa note sur 20 atteint celle du seuil ; 68 %
   * s'affiche 14/20 et atteint 70. Aucune règle ne compare le pourcentage brut à un seuil.
   */
  reaches: (scorePercent: number, threshold: number): boolean => Grading.gradeOn20(scorePercent) >= Grading.gradeOn20(threshold),

  /** Le sans-faute est un fait, pas une note : 98 % s'affiche 20/20 mais n'est pas un sans-faute. */
  isPerfect: (scorePercent: number): boolean => scorePercent >= PERFECT_THRESHOLD,

  /** Palier le plus haut atteint, Bronze au moins : à ne demander que pour une copie qui gagne une médaille (isMedalEarned). */
  badgeFor: (scorePercent: number): BadgeLevel => (Grading.isPerfect(scorePercent) ? "diamond" : levelFor(scorePercent)),

  /**
   * UDR-0205 : sous 10/20, une copie gagne le Bronze seulement si au moins la moitié des questions ont une réponse ; une copie
   * vide ne gagne rien. answered compte aussi les questions du cahier. Même règle, en SQL, dans la query Medals.
   */
  isMedalEarned: (scorePercent: number, { answered, questionCount }: { answered: number; questionCount: number }): boolean =>
    answered > 0 && (Grading.reaches(scorePercent, PASS_THRESHOLD) || answered * 2 >= questionCount),

  /** La médaille que donne une session terminée ; sans médaille gagnée, null (« À refaire »). */
  sessionMedal: (scorePercent: number, { earned }: { earned: boolean }): BadgeLevel | null =>
    earned ? Grading.badgeFor(scorePercent) : null,

  /**
   * Le badge qui range un élève dans une classe (UDR enseignant §3.2). scores : les notes retenues de ses exercices assignés
   * faits ; allPerfect : tous sans faute. Sans médaille dans la classe, « Pas encore » (null), quelles que soient les notes ;
   * avec une médaille et sans note retenue, Bronze.
   */
  classBadgeFor(input: { scores: readonly number[]; allPerfect: boolean; hasMedal: boolean }): BadgeLevel | null {
    if (!input.hasMedal) return null
    if (input.scores.length === 0) return "bronze"
    if (input.allPerfect) return "diamond"

    return levelFor(input.scores.reduce((sum, score) => sum + score, 0) / input.scores.length)
  },

  /** Un badge ne monte que vers un palier strictement supérieur. */
  isUpgrade(current: BadgeLevel | null, candidate: BadgeLevel | null): boolean {
    if (candidate === null) return false

    return current === null || BADGE_ORDER.indexOf(candidate) > BADGE_ORDER.indexOf(current)
  },

  /** Arrondi vers le bas : le Diamant exige toutes les réponses justes. */
  scorePercent: ({ correct, total }: { correct: number; total: number }): number => (total === 0 ? 0 : Math.floor((correct * 100) / total)),

  /** La part des points d'une question que la tentative rapporte ; sans tentative, 0. */
  share(question: Pick<Question, "blanks">, attempt: Pick<QuestionAttempt, "correct" | "blankResults"> | null): Share {
    if (attempt === null) return [0, 1]

    return Grading.shareOf({ blanks: question.blanks, correct: attempt.correct, blankResults: attempt.blankResults })
  },

  /**
   * Une case : 1 si juste, 0 sinon (`correct` seul, comme les tentatives d'avant les cases). Plusieurs : cases justes / cases ;
   * sans verdict par case (copie laissée vide), 0.
   */
  shareOf: (input: { blanks: number; correct: boolean | null; blankResults: readonly boolean[] }): Share =>
    input.blanks === 1 ? [input.correct === true ? 1 : 0, 1] : [input.blankResults.filter(Boolean).length, input.blanks],

  /**
   * Les points rapportés sur ceux des questions corrigées automatiquement (les seules à donner ici), en fractions exactes,
   * arrondi vers le bas une seule fois, à la fin (ADR-0115, ADR cases §6). Sans question corrigée automatiquement, 0.
   */
  pointsPercent(graded: readonly (readonly [points: number, share: Share | boolean | null])[]): number {
    const lines = graded.map(([points, share]) => ({ points: exactPoints(points), share: asShare(share) }))
    const scale = Math.max(0, ...lines.map(({ points }) => points.scale))
    let total = 0n
    let earned = 0n
    let divisor = 1n
    for (const { points, share } of lines) {
      const [numerator, denominator] = share
      total += points.at(scale)
      earned = earned * BigInt(denominator) + points.at(scale) * BigInt(numerator) * divisor
      divisor *= BigInt(denominator)
    }
    return total === 0n ? 0 : Number((earned * 100n) / (total * divisor))
  },

  /** Le seul endroit de l'arrondi. */
  gradeOn20: (scorePercent: number): number => Math.round(scorePercent / 5),

  masteryFor(scorePercent: number): Mastery {
    if (Grading.reaches(scorePercent, MASTERY_THRESHOLD)) return "acquired"
    return Grading.reaches(scorePercent, PASS_THRESHOLD) ? "fragile" : "struggling"
  },
}

const asShare = (share: Share | boolean | null): Share => (typeof share === "object" && share !== null ? share : [share ? 1 : 0, 1])

function exactPoints(points: number): Decimal {
  const exact = Decimal.from(points)
  if (exact === null) throw new RangeError(`points illisibles : ${points}`)
  return exact
}
