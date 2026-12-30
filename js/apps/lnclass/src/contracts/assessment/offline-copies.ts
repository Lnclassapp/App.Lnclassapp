import type { FigureModel, PlayQuestion } from "./exercise-sessions.ts"

/** GET /exercises/:public_id/offline_copy : la copie en ligne, sans session, sans indice et sans aucune bonne réponse. */
export type OfflineSheetModel = {
  readonly exercisePublicId: string
  readonly exerciseTitle: string
  readonly statement: string
  readonly statementBlocks: readonly unknown[]
  readonly figure: FigureModel | null
  readonly questions: readonly PlayQuestion[]
}
