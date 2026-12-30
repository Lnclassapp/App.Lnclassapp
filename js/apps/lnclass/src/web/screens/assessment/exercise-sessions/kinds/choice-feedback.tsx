import { MathText } from "#web/components/rich-html.tsx"
import { cx } from "#web/lib/cx.ts"
import { type FeedbackProps, letter } from "./props.ts"

/** « Ton choix » : les seules propositions cochées, avec leur lettre à l'écran ; jamais la bonne réponse. */
export const ChoiceFeedback = ({ feedback: { correct, selectedAnswers } }: FeedbackProps) => (
  <ul className="space-y-2" aria-labelledby="feedback-selected">
    {selectedAnswers.map(({ index, content }) => (
      <li
        key={index}
        className={cx(
          "flex min-h-tap items-center gap-3 rounded-ln border-2 bg-white px-4 py-3 font-medium",
          correct ? "border-success bg-success-soft" : "border-line",
        )}
      >
        <span
          className={cx(
            "grid size-8 shrink-0 place-items-center rounded-full text-sm font-medium",
            correct ? "bg-success text-white" : "bg-mist text-ink",
          )}
          aria-hidden="true"
        >
          {letter(index)}
        </span>
        <MathText text={content} className="min-w-0 flex-1" />
      </li>
    ))}
  </ul>
)
