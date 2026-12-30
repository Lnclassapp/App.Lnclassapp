import type { ReviewQuestionModel } from "#contracts/assessment/session-results.ts"
import messages from "#i18n/generated/assessment/session_results.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { Icon } from "#web/components/icon.tsx"
import { MathText } from "#web/components/rich-html.tsx"

type Answer = ReviewQuestionModel["answers"][number]
const t = scope(messages, "assessment.session_results.question_review")
const ROW = "flex min-h-tap flex-wrap items-center gap-x-3 gap-y-1 rounded-ln border"

/** Les propositions, la bonne et le choix de l'élève marqués ; sans la correction, son choix seul. */
export function ChoiceReview({ question: { answers }, isRevealed }: { question: ReviewQuestionModel; isRevealed: boolean }) {
  if (isRevealed)
    return (
      <ul className="space-y-2" aria-label={t(".answers")}>
        {answers.map((answer, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: une copie rendue ne bouge pas
          <Row key={index} {...answer} />
        ))}
      </ul>
    )
  return (
    answers.length > 0 && (
      <p className="text-sm text-mute">
        {t(".selected")} :{" "}
        {answers.map(({ content }, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: une copie rendue ne bouge pas
          <span key={index}>
            {index > 0 && " ; "}
            <strong className="text-ink">
              <MathText text={content} />
            </strong>
          </span>
        ))}
      </p>
    )
  )
}

function Row({ content, selected, correct }: Answer) {
  if (!correct && !selected)
    return (
      <li className={`${ROW} border-line px-4 py-2`}>
        <span className="size-4 shrink-0 rounded-full border-2 border-line" aria-hidden="true" />
        <MathText className="min-w-0 grow basis-40 text-mute" text={content} />
      </li>
    )
  return (
    <li
      className={`${ROW} ${correct ? "border-success bg-success-soft" : "border-error bg-error-soft"} px-4 py-2`}
      data-correct={correct ? "" : undefined}
      data-selected={selected ? "" : undefined}
    >
      <Icon name={correct ? "check-circle" : "x-circle"} variant="mini" className={correct ? "text-success" : "text-error"} />
      <MathText className="min-w-0 grow basis-40 font-medium text-ink" text={content} />
      <span data-answer-labels="" className="flex flex-wrap gap-2">
        {correct && (
          <Badge tone="success" size="sm">
            {t(".correct")}
          </Badge>
        )}
        {selected && <Badge size="sm">{t(".student_choice")}</Badge>}
      </span>
    </li>
  )
}
