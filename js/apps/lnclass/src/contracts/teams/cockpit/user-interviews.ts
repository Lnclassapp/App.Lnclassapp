import { z } from "zod"
import type { UserSheetModel } from "./users.ts"

/** Une valeur qui n'est pas un texte vaut absente, comme en Rails. */
const text = z.string().nullish().catch(null)
export const UserInterviewInput = z.object({ version: text, notes: text, step: text })

/** 409 : un autre équipier a écrit entre-temps ; la fiche est la sienne, rien n'est écrasé. */
export type InterviewConflict = { errors: { base: string[] }; sheet: UserSheetModel }
