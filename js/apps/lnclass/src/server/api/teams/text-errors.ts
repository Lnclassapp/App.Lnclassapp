import type { ErrorRecord } from "@lnclass/domain/shared/errors"
import { toSentence } from "#i18n/format.ts"
import { t } from "#i18n/server.ts"

/** Les codes d'une correction de texte, en français : le premier sous un champ ; tous, en une phrase, en tête et sous une question. */
export const textErrors = (
  errors: ErrorRecord,
  scope: "teams.essentials.text_errors" | "teams.exercises.text_errors",
): Record<string, string[]> =>
  Object.fromEntries(
    Object.entries(errors).flatMap(([key, codes]) => {
      const texts = [...new Set(codes.map((code) => t(`${scope}.${String(code)}`, { default: t(`${scope}.invalid`) })))]
      if (texts.length === 0) return []
      return [[key, key === "base" || key.startsWith("questions.") ? [toSentence(texts)] : texts.slice(0, 1)]]
    }),
  )
