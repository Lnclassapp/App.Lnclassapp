import { Grading, type Mastery } from "./grading.ts"

export type Trend = "decline" | "stagnant" | "stable" | "progress"

const PROGRESS_MARGIN = 10
const MIN_DONE_FOR_READING = 5
/** Du plus fragile au plus solide : l'ordre tranche les égalités de la dominante. */
const CATEGORIES = ["struggling", "fragile", "acquired"] as const satisfies readonly Mastery[]
/** Ordre des élèves d'une catégorie (§4.7) : qui a le plus besoin de l'enseignant d'abord ; null = un seul essai. */
const TREND_ORDER: readonly (Trend | null)[] = Object.freeze(["decline", "stagnant", null, "stable", "progress"])

/** La compréhension d'un exercice assigné (ADR-0079 §4.2 à §4.7). */
export const Comprehension = {
  PROGRESS_MARGIN,
  MIN_DONE_FOR_READING,
  CATEGORIES,
  TREND_ORDER,

  categoryFor: (best: number): Mastery => Grading.masteryFor(best),

  /** scores : les notes des sessions faites, dans l'ordre de completed_at ; null avec moins de deux. */
  trendFor(scores: readonly number[]): Trend | null {
    const [first] = scores
    const last = scores.at(-1)
    if (scores.length < 2 || first === undefined || last === undefined) return null

    const best = Math.max(...scores)
    if (best - last >= PROGRESS_MARGIN) return "decline"
    if (best - first >= PROGRESS_MARGIN) return "progress"
    return Grading.reaches(best, Grading.MASTERY_THRESHOLD) ? "stable" : "stagnant"
  },

  /** La catégorie la plus nombreuse, la plus fragile à égalité ; null sans élève. */
  dominant(counts: Readonly<Partial<Record<Mastery, number>>>): Mastery | null {
    const most = Math.max(...CATEGORIES.map((category) => counts[category] ?? 0))
    return most === 0 ? null : (CATEGORIES.find((category) => (counts[category] ?? 0) === most) ?? null)
  },

  isReadable: (done: number): boolean => done >= MIN_DONE_FOR_READING,

  /** rate : part de bonnes réponses à la question, en % entier. Comme un score, elle se lit sur 20 : 48 % s'affiche 10/20. */
  isToRevisit: (rate: number | null): boolean => rate !== null && !Grading.reaches(rate, Grading.PASS_THRESHOLD),
}
