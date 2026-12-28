// Le brouillon d'une copie : gardé à chaque réponse, il survit à l'app tuée.
import type { ExercisePack } from "@lnclass/trial-contract"
import { type Answers, startingAnswers } from "./answers.ts"
import { phone } from "./db.ts"

export type Draft = {
  /** Tiré avec le brouillon : si l'app meurt entre « copie écrite » et « brouillon effacé », la même copie n'est pas rendue deux fois. */
  client_copy_id: string
  digest: string
  layout: string
  started_at: string
  answers: Answers
  touched: boolean
}

const key = (student: string, exercise: string) => `${student}|${exercise}`

/** Les réponses sont des rangs dans un ordre d'affichage : elles ne valent que pour cet ordre. */
export const layoutOf = (pack: ExercisePack): string => JSON.stringify(pack.questions.map((question) => [question.id, question.display]))

export const newDraft = (pack: ExercisePack, now = new Date(), id: string = crypto.randomUUID()): Draft => ({
  client_copy_id: id,
  digest: pack.digest,
  layout: layoutOf(pack),
  started_at: now.toISOString(),
  answers: startingAnswers(pack),
  touched: false,
})

export const readDraft = async (student: string, exercise: string): Promise<Draft | null> =>
  ((await phone.get("drafts", key(student, exercise))) as Draft | undefined) ?? null
export const saveDraft = (student: string, exercise: string, draft: Draft): Promise<void> =>
  phone.put("drafts", key(student, exercise), draft)
export const deleteDraft = (student: string, exercise: string): Promise<void> => phone.remove("drafts", key(student, exercise))

export const fits = (draft: Draft, pack: ExercisePack): boolean => draft.digest === pack.digest && draft.layout === layoutOf(pack)

/**
 * Le serveur rend un nouveau paquet pendant qu'une copie est commencée.
 * swap : mêmes questions, même ordre, on prend le nouveau. keep : l'ordre a changé, on garde l'ancien, encore accepté.
 * restart : l'exercice a changé, le serveur refuserait la copie ; on recommence.
 */
export function onFreshPack(draft: Draft, fresh: ExercisePack): "swap" | "keep" | "restart" {
  if (fits(draft, fresh)) return "swap"
  return draft.touched && draft.digest === fresh.digest ? "keep" : "restart"
}

/** Écrit la dernière version, une écriture à la fois : taper vite ne fait pas la queue sur un petit téléphone. */
export function draftSaver(save: (draft: Draft) => Promise<void>, onSaved: (error: unknown) => void) {
  let next: Draft | null = null
  let running: Promise<void> | null = null

  async function drain() {
    while (next) {
      const draft = next
      next = null
      try {
        await save(draft)
        onSaved(null)
      } catch (error) {
        onSaved(error)
      }
    }
    running = null
  }

  return {
    push(draft: Draft): void {
      next = draft
      running ??= drain()
    },
    /** Attend l'écriture en cours : effacer le brouillon avant elle le ferait revenir. */
    settle: async (): Promise<void> => {
      await running
    },
  }
}
