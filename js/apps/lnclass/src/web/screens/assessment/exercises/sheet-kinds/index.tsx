import type { ComponentType } from "react"
import type { QuestionKind } from "#contracts/assessment/exercise-sessions.ts"
import type { SheetQuestion } from "#contracts/assessment/exercises.ts"
import sessions from "#i18n/generated/assessment/exercise_sessions.ts"
import exercises from "#i18n/generated/assessment/exercises.ts"
import results from "#i18n/generated/assessment/session_results.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { Icon } from "#web/components/icon.tsx"
import { MathText } from "#web/components/rich-html.tsx"
import { cx } from "#web/lib/cx.ts"

type Props = { question: SheetQuestion }
const t = scope(sessions, "assessment.exercise_sessions.kinds")
const tPreview = scope(exercises, "assessment.exercises.questions_preview")
const tReview = scope(results, "assessment.session_results.question_review")

const letter = (index: number): string => String.fromCharCode("A".charCodeAt(0) + index)

/** Une ligne de la feuille : son repère, puis son texte. */
const Line = ({ mark, text, className }: { mark: string | number; text: string; className?: string }) => (
  <li className={cx("flex items-start gap-2", className)}>
    <span className="shrink-0 font-medium" aria-hidden="true">
      {mark}.
    </span>
    <MathText className="min-w-0 flex-1" text={text} />
  </li>
)

/** Les propositions dans le mélange de l'exercice ; la bonne n'est marquée que pour qui a le droit de la voir. */
const Choice = ({ question }: Props) => (
  <ul className="space-y-1.5" aria-label={tPreview(".answers")}>
    {question.answers.map(({ content, correct }, index) => (
      <li
        // biome-ignore lint/suspicious/noArrayIndexKey: les propositions d'une feuille ne bougent pas
        key={index}
        data-correct={correct || undefined}
        className={cx("answer flex items-start gap-2 text-ink", correct && "rounded-ln bg-success-soft px-3 py-2 font-medium")}
      >
        <span className="shrink-0 font-medium" aria-hidden="true">
          {letter(index)}.
        </span>
        <MathText className="min-w-0 flex-1" text={content} />
        {correct && (
          <Badge tone="success" size="sm">
            {tPreview(".correct")}
          </Badge>
        )}
      </li>
    ))}
  </ul>
)

const FillBlank = () => <p className="text-sm text-mute">{t(".fill_blank.legend")}</p>

const Matching = ({ question: { prompts, items } }: Props) => (
  <div className="grid grid-cols-2 gap-4 text-ink">
    <ul className="space-y-1.5" aria-label={t(".matching.left")}>
      {prompts.map((prompt, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: les propositions d'une feuille ne bougent pas
        <Line key={index} mark={index + 1} text={prompt} />
      ))}
    </ul>
    <ul className="space-y-1.5" aria-label={t(".matching.right")}>
      {items.map(({ index, content }) => (
        <Line key={index} mark={letter(index)} text={content} />
      ))}
    </ul>
  </div>
)

const Notebook = () => (
  <p className="flex items-center gap-1.5 text-sm text-mute">
    <Icon name="pencil" variant="mini" size="sm" />
    {t(".notebook.to_do")}
  </p>
)

const Numeric = ({ question: { unit } }: Props) => (
  <MathText as="p" className="text-ink" text={`${t(".numeric.label")} : ……………${unit ? ` ${unit}` : ""}`} />
)

const Ordering = ({ question }: Props) => (
  <ul className="space-y-1.5" aria-label={t(".ordering.steps")}>
    {question.items.map(({ index, content }) => (
      <Line key={index} mark={letter(index)} text={content} className="text-ink" />
    ))}
  </ul>
)

const Written = ({ question: { starter, correction } }: Props) => (
  <>
    <MathText as="p" className="text-ink" text={starter?.trim() ? starter : "……………………………"} />
    {correction && correction.criteria.length > 0 && (
      <div className="mt-3">
        <p className="text-sm font-medium text-ink">{tReview(".criteria")}</p>
        <ul className="mt-1 list-inside list-disc space-y-0.5 text-sm text-ink">
          {correction.criteria.map((criterion) => (
            <MathText key={criterion} as="li" text={criterion} />
          ))}
        </ul>
      </div>
    )}
  </>
)

/** `render "assessment/exercises/sheet_kinds/#{kind_name}"` : une question telle qu'on la distribuerait, rien à remplir. */
export const SHEET_KINDS: Readonly<Record<QuestionKind, ComponentType<Props>>> = {
  choice: Choice,
  fill_blank: FillBlank,
  matching: Matching,
  notebook: Notebook,
  numeric: Numeric,
  ordering: Ordering,
  select: Choice,
  written: Written,
}
