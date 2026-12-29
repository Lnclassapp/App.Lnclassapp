import { CopyInput } from "@lnclass/domain/assessment/dtos/copy-input"

/** Une clé que CopyInput refuse : la copie entière ne se lit pas. */
const UNREADABLE = "inconnue"

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * Ce que l'élève a posté, champ par champ : ni plus de quatre champs par question, ni autre clé que celles que la saisie lit.
 * L'écran et la feuille postent le numéro de la question ; son identifiant se retrouve ici et ne sort jamais.
 */
export function postedAnswers(posted: unknown, questions: readonly { number: number; id: number }[]): Record<string, unknown> {
  if (!isRecord(posted)) return {}
  const ids = new Map(questions.map(({ number, id }) => [String(number), String(id)]))
  return Object.fromEntries(
    Object.entries(posted).map(([number, fields]) => [
      ids.get(number) ?? `${UNREADABLE}-${number}`,
      isRecord(fields) ? Object.fromEntries(CopyInput.FIELDS.filter((name) => name in fields).map((name) => [name, fields[name]])) : {},
    ]),
  )
}
