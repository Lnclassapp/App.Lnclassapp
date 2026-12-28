import { MathText } from "#web/components/rich-html.tsx"
import { cx } from "#web/lib/cx.ts"
import { FEEDBACK, type FeedbackProps } from "./props.ts"

/** « Ton choix » d'un ordre : les étapes comme l'élève les a rangées ; le bon ordre n'est jamais montré. */
export const OrderingFeedback = ({ feedback: { correct, selectedAnswers } }: FeedbackProps) => (
  <ol
    aria-labelledby="feedback-selected"
    className={cx("space-y-1.5 rounded-ln border-2 px-4 py-3 font-medium text-ink", FEEDBACK(correct))}
  >
    {selectedAnswers.map(({ index, content }, rank) => (
      <li key={index}>
        {rank + 1}. <MathText text={content} />
      </li>
    ))}
  </ol>
)
