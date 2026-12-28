import { z } from "zod"

/** POST /courses/:course_slug/notions/:slug/practice_check ; `answers` est ramené à sa forme par `practiceResponses`. */
export const PracticeBody = z.object({ digest: z.unknown().optional(), answers: z.unknown().optional() })

type Prompt = { content: string; hint: string | null }

/** Une question d'entraînement avant « Vérifier » : ni réponse, ni position, ni identifiant. Les propositions sont dans l'ordre d'affichage. */
export type PracticeQuestion = Prompt &
  (
    | { kind: "numeric" | "fill_blank"; unit: string | null }
    /** value : l'indice d'affichage parmi toutes les propositions de la question. */
    | { kind: "select"; unit: string | null; choices: { value: number; blank: number; content: string }[] }
    | { kind: "choice"; multiple: boolean; choices: string[] }
    | { kind: "ordering"; items: string[] }
    | { kind: "matching"; rows: string[]; items: string[] }
    | { kind: "written"; starter: string | null }
    | { kind: "notebook" }
  )
/** digest : la version de l'entraînement, renvoyée à chaque « Vérifier ». */
export type PracticeModel = { statement: string; digest: string; questions: PracticeQuestion[] }

export type PracticeVerdict = "correct" | "wrong" | "blank"
/** verdicts : un par case ; expected : la bonne réponse de chaque case. */
export type PracticeResult = { number: number; verdicts: PracticeVerdict[]; expected: string[]; explanation: string | null }
export type PracticeCheck = { status: "all_correct" | "some_wrong" | "incomplete" | "done"; questions: PracticeResult[] }

/** Les jetons d'un parcours invité, renouvelés à chaque réponse ; absents du parcours connecté. */
type Renewed = { revisionAttempt?: string | null; revisionContact?: string | null }
/** 200. */
export type PracticeChecked = Renewed & { state: "checked"; check: PracticeCheck }
/**
 * 409, 429 ou 402 : `errors.base` porte la phrase à montrer. Une campagne refusée en 429 peut rendre le corrigé déjà débloqué, et la
 * version actuelle de l'entraînement.
 */
export type PracticeRefused = Renewed & {
  state: "changed" | "rate_limited" | "subscription_required"
  errors: { base: string[] }
  check?: PracticeCheck | null
  practice?: PracticeModel
}
export type PracticeReply = PracticeChecked | PracticeRefused
