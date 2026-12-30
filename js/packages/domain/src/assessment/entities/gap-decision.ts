import { Grading } from "./grading.ts"

export type GapDecisionKind = "open" | "increment" | "remediated" | "self_corrected" | "none"

export const GapDecision = {
  /**
   * Une seule échelle, la médaille (décisions du porteur, 2026-10-19 puis 2026-11-09), lue sur la note affichée : sous l'Or
   * (Bronze ou Argent), la lacune s'ouvre ou compte un échec de plus ; à l'Or et au Diamant, une lacune en attente est levée.
   * Une copie sans réponse (treated faux) n'a aucune médaille : elle n'ouvre rien et ne compte rien.
   */
  call(input: { scorePercent: number; pendingGap: object | null; sessionKind: string; treated: boolean }): GapDecisionKind {
    if (!input.treated) return "none"
    if (!Grading.reaches(input.scorePercent, Grading.GOLD_THRESHOLD)) return input.pendingGap ? "increment" : "open"
    if (!input.pendingGap) return "none"

    return input.sessionKind === "remediation" ? "remediated" : "self_corrected"
  },
}
