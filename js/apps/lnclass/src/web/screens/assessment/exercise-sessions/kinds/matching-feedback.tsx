import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope } from "#i18n/index.ts"
import { MathText } from "#web/components/rich-html.tsx"
import { cx } from "#web/lib/cx.ts"
import { FEEDBACK, type FeedbackProps } from "./props.ts"

const t = scope(messages, "assessment.exercise_sessions.kinds.matching")

/** « Ton choix » d'un relier : les paires de l'élève, sans dire lesquelles sont justes. */
export const MatchingFeedback = ({ feedback: { correct, pairs } }: FeedbackProps) => (
  <ul
    aria-labelledby="feedback-selected"
    className={cx("space-y-1.5 rounded-ln border-2 px-4 py-3 font-medium text-ink", FEEDBACK(correct))}
  >
    {pairs.map(({ left, right }, rank) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: les paires ne bougent pas, deux gauches peuvent se ressembler
      <li key={rank}>
        <MathText text={left} /> <span aria-hidden="true">→</span>
        <span className="sr-only">{t(".with")}</span> <MathText text={right ?? ""} />
      </li>
    ))}
  </ul>
)
