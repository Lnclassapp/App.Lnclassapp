import type { KnowledgeGap } from "../entities/knowledge-gap.ts"

export interface KnowledgeGapRepositoryPort {
  /** essentialId null (exercice de toute la leçon) : aucune lacune. */
  pendingFor(input: { studentId: number; essentialId: number | null }): Promise<KnowledgeGap | null>
  find(input: { id: number }): Promise<KnowledgeGap | null>
  /** Une création qui heurte l'index partiel renvoie la lacune en attente. */
  open(input: { studentId: number; essentialId: number; sourceSessionId: number; at: Date }): Promise<KnowledgeGap>
  /** failed_sessions_count + 1. → true */
  increment(input: { id: number }): Promise<boolean>
  /** → true */
  resolve(input: { id: number; status: "remediated" | "self_corrected"; sessionId: number; at: Date }): Promise<boolean>
}
