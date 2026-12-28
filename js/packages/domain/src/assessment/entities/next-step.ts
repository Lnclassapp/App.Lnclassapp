import type { Mastery } from "./grading.ts"

export type NextStepKind = "remind" | "look_at_each" | "revisit_notion" | "revisit_questions" | "chase" | "watch_decline" | "move_on"

export const NextStep = {
  /**
   * Le prochain geste de l'enseignant (ADR-0097 §4.6) : le premier cas vrai l'emporte. done : élèves présents qui l'ont fait ;
   * pending : présents qui ne l'ont pas fait ; decline : élèves en baisse ; null si personne ne l'a fait.
   */
  for(input: { done: number; pending: number; readable: boolean; dominant: Mastery | null; decline: number }): NextStepKind | null {
    if (input.done === 0) return null
    if (!input.readable) return input.pending > 0 ? "remind" : "look_at_each"
    if (input.dominant === "struggling") return "revisit_notion"
    if (input.dominant === "fragile") return "revisit_questions"
    // Des élèves n'ont pas rendu : on ne félicite pas la classe, on les relance.
    if (input.pending > 0) return "chase"

    return input.decline > 0 ? "watch_decline" : "move_on"
  },

  /**
   * « Reprenez la question 3 en classe » : le numéro (à partir de 1) de la question la moins réussie, la première à égalité ;
   * null si aucune n'a de tentative.
   */
  weakestQuestion(rates: readonly (number | null)[]): number | null {
    const known = rates.filter((rate) => rate !== null)
    return known.length === 0 ? null : rates.indexOf(Math.min(...known)) + 1
  },
}
