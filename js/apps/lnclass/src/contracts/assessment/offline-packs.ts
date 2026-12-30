import type { Question } from "@lnclass/grader"

/** `id` est le numéro de la question dans l'exercice (1, 2…), jamais son identifiant : les champs de la feuille portent le même. */
export type OfflinePackQuestion = Question & { readonly content: string; readonly explanation: string | null }

/** GET /exercises/:public_id/offline_pack. Les noms sont ceux de Rails : le paquet est rangé tel quel sur le téléphone. */
export type OfflinePackModel = {
  readonly exercise_public_id: string
  readonly title: string
  /** L'empreinte de la version des questions. */
  readonly digest: string
  readonly issued_at: string
  /** Signé pour cet élève, cet exercice et cette empreinte ; rendu avec la copie. */
  readonly token: string
  readonly questions: readonly OfflinePackQuestion[]
}
