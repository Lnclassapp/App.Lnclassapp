import { z } from "zod"

/** POST /exercise_sessions/:public_id/hints : le numéro de la question dans l'exercice. */
export const hintBody = z.looseObject({ number: z.unknown().optional() })
export type OpenedHintModel = { readonly number: number; readonly hint: string }
