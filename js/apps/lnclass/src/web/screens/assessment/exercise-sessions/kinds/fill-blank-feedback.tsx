import { cx } from "#web/lib/cx.ts"
import { FEEDBACK, type FeedbackProps } from "./props.ts"

/** « Ton choix » d'un texte à trous : ce que l'élève a écrit, tel quel. */
export const FillBlankFeedback = ({ feedback: { correct, responseText } }: FeedbackProps) => (
  // biome-ignore lint/a11y/useAriaPropsSupportedByRole: même attribut que la vue Rails
  <p
    aria-labelledby="feedback-selected"
    className={cx("flex min-h-tap items-center rounded-ln border-2 px-4 py-3 font-medium text-ink", FEEDBACK(correct))}
  >
    {responseText}
  </p>
)
