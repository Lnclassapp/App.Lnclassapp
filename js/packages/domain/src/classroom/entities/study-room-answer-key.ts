/** Une bonne réponse, avec son explication quand il y en a une. */
export type StudyRoomAnswerKeyEntry = { readonly text?: string; readonly explanation?: string }

/** Le corrigé d'une séance ; entries : clé de question → réponse. */
export type StudyRoomAnswerKey = {
  readonly kind: "automatic" | "manual" | "pending"
  readonly entries: Readonly<Record<string, StudyRoomAnswerKeyEntry>>
}
