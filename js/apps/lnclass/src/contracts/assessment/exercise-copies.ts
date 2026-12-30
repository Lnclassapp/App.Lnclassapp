import { z } from "zod"

/** La réponse d'une question : les noms de Rails, toutes les valeurs en texte. `display_order` porte des indices d'affichage, jamais un id. */
export type PostedAnswer = {
  response_text?: string
  display_order?: readonly string[]
  /** Une question à plusieurs cases : le texte de chaque case, par son rang (« 0 », « 1 »…). */
  blanks?: Readonly<Record<string, string>>
}
/** Les réponses par numéro de question (1, 2…). */
export type PostedAnswers = Readonly<Record<string, PostedAnswer>>

/** POST /sessions/:public_id/copy. Une forme inattendue ne vaut pas 400 : c'est une copie vide ou illisible, jugée par le use case. */
export const copyBody = z.looseObject({ answers: z.unknown().optional() })
