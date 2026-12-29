import { z } from "zod"

export type SheetCheckCode = "paused" | "archived" | "assigned_pending" | "assignment_closed" | "invalid_copy" | "failed"

/** Le refus de « Vérifier ma réponse », dit dans l'exercice. `resumeAt` : la fin de la pause ; `lines` : une phrase par question refusée. */
export type SheetCheckRefusal = { code: SheetCheckCode; resumeAt: string | null; lines: string[] }

/** POST /exercises/:exercise_public_id/sheet_check. Une forme inattendue ne vaut pas 400 : comme dans Rails, elle vaut « rien ». */
export const sheetCheckBody = z.looseObject({
  return_to: z.unknown().optional(),
  sheet: z.unknown().optional(),
  assignment_public_id: z.unknown().optional(),
  /** `{ answers: { "<numéro de la question>": réponse } }` */
  copy: z.unknown().optional(),
})
