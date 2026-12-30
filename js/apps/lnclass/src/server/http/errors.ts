import type { ErrorEntry, ErrorRecord } from "@lnclass/domain/shared/errors"
import { hasTranslation, t } from "#i18n/server.ts"

export type FormErrors = Record<string, string[]>
export type FormOptions = {
  /** « dtos/identity/sign_in_input » : la clé des textes de Rails (static modelKey de la saisie). Une classe fille donne aussi celle de sa mère. */
  modelKey?: string | readonly string[]
}

const CODE = /^[a-z][a-z0-9_]*$/

/** ActiveModel::Error.generate_message : le texte sous le champ, sans le nom du champ (les vues lisent errors[:champ]). */
export function errorMessage(attribute: string, entry: ErrorEntry, { modelKey = [] }: FormOptions = {}): string {
  const { code, ...values } = typeof entry === "string" ? { code: entry } : entry
  // Comme en Ruby, un texte déjà écrit reste tel quel ; seul un code se traduit.
  if (!CODE.test(code)) return code
  const models = typeof modelKey === "string" ? [modelKey] : modelKey
  const candidates = [
    ...models.flatMap((model) => [
      `activemodel.errors.models.${model}.attributes.${attribute}.${code}`,
      `activemodel.errors.models.${model}.${code}`,
    ]),
    `activemodel.errors.messages.${code}`,
    `errors.attributes.${attribute}.${code}`,
    `errors.messages.${code}`,
  ]
  const key = candidates.find(hasTranslation) ?? (candidates[0] as string)
  return t(key, { ...values, attribute: attributeName(attribute, models) })
}

/** human_attribute_name. */
export function attributeName(attribute: string, models: readonly string[] = []): string {
  const candidates = [...models.map((model) => `activemodel.attributes.${model}.${attribute}`), `attributes.${attribute}`]
  const key = candidates.find(hasTranslation)
  return key ? t(key, { count: 1 }) : humanize(attribute)
}

const humanize = (attribute: string): string => {
  const words = attribute.replace(/^_+/, "").replace(/_id$/, "").replace(/[._]+/g, " ").trim().toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** Les erreurs de plusieurs sources (saisie puis use case), traduites, sans doublon. */
export function translateErrors(records: readonly ErrorRecord[], options: FormOptions = {}): FormErrors {
  const errors: FormErrors = {}
  for (const record of records)
    for (const [attribute, entries] of Object.entries(record)) {
      const messages = entries.map((entry) => errorMessage(attribute, entry, options))
      errors[attribute] = [...new Set([...(errors[attribute] ?? []), ...messages])]
    }
  return errors
}
