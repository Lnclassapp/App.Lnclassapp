import { cx } from "#web/lib/cx.ts"
import { FEEDBACK, type FeedbackProps } from "./props.ts"

/** « Ton choix » d'une réponse en nombre : la saisie, jamais la valeur attendue. */
export const NumericFeedback = ({ feedback: { correct, responseText } }: FeedbackProps) => (
  // biome-ignore lint/a11y/useAriaPropsSupportedByRole: même attribut que la vue Rails
  <p
    aria-labelledby="feedback-selected"
    className={cx(
      "flex min-h-tap items-center rounded-ln border-2 px-4 py-3 font-display text-xl font-medium text-ink tabular-nums",
      FEEDBACK(correct),
    )}
  >
    {responseText}
  </p>
)
