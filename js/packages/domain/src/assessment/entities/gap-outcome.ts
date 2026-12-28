export type GapOutcomeKind = "opened" | "lifted" | "still_pending"

type LinkedGap = {
  readonly id: number
  readonly status: string
  readonly sourceSessionId: number | null
  readonly resolvedBySessionId: number | null
}

export const GapOutcome = {
  /** Ce que cette session a fait à la fiche liée (ADR-0101 §4.3) ; null si une autre session s'en est chargée. */
  call(input: { sessionId: number; sessionKind: string; knowledgeGapId: number | null; gap: LinkedGap | null }): GapOutcomeKind | null {
    const { sessionId, sessionKind, knowledgeGapId, gap } = input
    if (gap === null) return null
    if (gap.sourceSessionId === sessionId) return "opened"
    if (gap.resolvedBySessionId === sessionId) return "lifted"
    return sessionKind === "remediation" && gap.id === knowledgeGapId && gap.status === "pending" ? "still_pending" : null
  },
}
