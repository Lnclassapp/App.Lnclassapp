import type { ComponentType } from "react"
import type { QuestionKind } from "#contracts/assessment/exercise-sessions.ts"
import type { ReviewQuestionModel } from "#contracts/assessment/session-results.ts"
import exercises from "#i18n/generated/assessment/exercises.ts"
import messages from "#i18n/generated/assessment/session_results.ts"
import { scope } from "#i18n/index.ts"
import { MathText } from "#web/components/rich-html.tsx"
import { unwrapParagraph } from "#web/lib/editor-markup.ts"
import { BlanksReview } from "./blanks-review.tsx"
import { ChoiceReview } from "./choice-review.tsx"

type Props = { question: ReviewQuestionModel; isRevealed: boolean }
const t = scope(messages, "assessment.session_results.question_review")
const tolerance = scope(exercises, "assessment.exercises.solution")

/** « Ta réponse : … », en une ligne. */
const Response = ({ text }: { text: string | null }) =>
  text !== null && (
    <p className="text-sm text-mute">
      {t(".selected")} : <MathText className="font-bold text-ink" text={text} />
    </p>
  )

/** Plusieurs cases : la phrase et un verdict par case. */
const FillBlankReview = ({ question, isRevealed }: Props) => {
  if (question.blanks) return <BlanksReview question={question} blanks={question.blanks} isRevealed={isRevealed} />
  return (
    <>
      <Response text={question.responseText} />
      {isRevealed && question.solution.length > 0 && (
        <p className="mt-1 text-sm text-success" data-correct="">
          {t(".accepted")} : <MathText className="font-bold" text={question.solution.map(unwrapParagraph).join(" ; ")} />
        </p>
      )}
    </>
  )
}

const NumericReview = ({ question, isRevealed }: Props) => {
  const { blanks, unit, solution, tolerance: margin } = question
  if (blanks) return <BlanksReview question={question} blanks={blanks} isRevealed={isRevealed} unit={unit} />
  return (
    <>
      <Response text={question.responseText} />
      {isRevealed && solution.length > 0 && (
        <p className="mt-1 text-sm text-success" data-correct="">
          {t(".expected")} : <MathText className="font-bold" text={`${unwrapParagraph(solution[0] ?? "")}${unit ? ` ${unit}` : ""}`} />
          {margin !== null && margin > 0 && ` ${tolerance(".tolerance", { tolerance: String(margin).replace(".", ",") })}`}
        </p>
      )}
    </>
  )
}

const OrderingReview = ({ question: { answers, solution }, isRevealed }: Props) => (
  <>
    {answers.length > 0 && (
      <>
        <p className="text-sm text-mute">{t(".selected")} :</p>
        <ol className="mt-1 space-y-0.5 text-sm font-medium text-ink">
          {answers.map(({ content }, rank) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: une copie rendue ne bouge pas
            <li key={rank}>
              {rank + 1}. <MathText text={content} />
            </li>
          ))}
        </ol>
      </>
    )}
    {isRevealed && solution.length > 0 && (
      <div className="mt-2 text-sm text-success" data-correct="">
        <p>{t(".right_order")} :</p>
        <ol className="mt-1 space-y-0.5 font-medium">
          {solution.map((step, rank) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: une copie rendue ne bouge pas
            <li key={rank}>
              {rank + 1}. <MathText text={step} />
            </li>
          ))}
        </ol>
      </div>
    )}
  </>
)

const MatchingReview = ({ question: { pairs, solution }, isRevealed }: Props) => (
  <>
    {pairs.length > 0 && (
      <>
        <p className="text-sm text-mute">{t(".selected")} :</p>
        <ul className="mt-1 space-y-0.5 text-sm font-medium text-ink">
          {pairs.map(({ left, right }) => (
            <li key={left}>
              <MathText text={left} /> → <MathText text={right ?? ""} />
            </li>
          ))}
        </ul>
      </>
    )}
    {isRevealed && solution.length > 0 && (
      <div className="mt-2 text-sm text-success" data-correct="">
        <p>{t(".right_pairs")} :</p>
        <ul className="mt-1 space-y-0.5 font-medium">
          {solution.map((pair) => (
            <MathText key={pair} as="li" text={pair} />
          ))}
        </ul>
      </div>
    )}
  </>
)

const SelectReview = ({ question, isRevealed }: Props) =>
  question.blanks ? (
    <BlanksReview question={question} blanks={question.blanks} isRevealed={isRevealed} />
  ) : (
    <ChoiceReview question={question} isRevealed={isRevealed} />
  )

const ModelAnswer = ({ text, className = "" }: { text: string | null; className?: string }) =>
  text?.trim() && (
    <div className={`${className}rounded-ln bg-mist px-4 py-3`}>
      <p className="text-sm font-medium text-ink">{t(".model_answer")}</p>
      <MathText as="p" className="mt-1 text-ink whitespace-pre-line" text={text} />
    </div>
  )

const NotebookReview = ({ question, isRevealed }: Props) => isRevealed && <ModelAnswer text={question.explanation} />

/** La grille est à cocher par l'élève : rien ne part au serveur. */
const WrittenReview = ({ question: { responseText, explanation, criteria }, isRevealed }: Props) => (
  <>
    <div className="text-sm text-mute">
      <p>{t(".selected")} :</p>
      {responseText?.trim() ? (
        <MathText
          as="p"
          className="mt-1 rounded-ln border border-line px-4 py-3 whitespace-pre-line text-ink"
          text={responseText}
          data-written-answer=""
        />
      ) : (
        <p className="mt-1 text-ink">{t(".nothing_written")}</p>
      )}
    </div>
    {isRevealed && <ModelAnswer className="mt-3 " text={explanation} />}
    {isRevealed && criteria.length > 0 && (
      <fieldset className="mt-3">
        <legend className="text-sm font-medium text-ink">{t(".criteria")}</legend>
        <ul className="mt-1">
          {criteria.map((criterion) => (
            <li key={criterion}>
              <label className="flex min-h-tap items-center gap-3 text-ink">
                <input type="checkbox" className="size-5 shrink-0 accent-brand" />
                <MathText text={criterion} />
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
    )}
  </>
)

/** `render "assessment/session_results/kinds/#{kind_name}_review"` : la réponse de l'élève et la bonne, selon le type. */
export const KIND_REVIEWS: Readonly<Record<QuestionKind, ComponentType<Props>>> = {
  choice: ChoiceReview,
  fill_blank: FillBlankReview,
  matching: MatchingReview,
  notebook: NotebookReview,
  numeric: NumericReview,
  ordering: OrderingReview,
  select: SelectReview,
  written: WrittenReview,
}
