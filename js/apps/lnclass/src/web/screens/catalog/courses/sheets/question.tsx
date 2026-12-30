import { FillBlank } from "@lnclass/domain/assessment/entities/question-kinds/fill-blank"
import type { FillQuestion } from "#contracts/catalog/sheets.ts"
import sessions from "#i18n/generated/assessment/exercise_sessions.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { MathText } from "#web/components/rich-html.tsx"
import { cx } from "#web/lib/cx.ts"
import { plainMarkup, unwrapParagraph } from "#web/lib/editor-markup.ts"
import { KIND_FIELDS } from "#web/screens/assessment/exercise-sessions/kinds/index.tsx"
import { RESPONSE_TEXT_MAX } from "#web/screens/assessment/exercise-sessions/kinds/props.ts"
import { Choice } from "./choice.tsx"
import type { ExerciseDraft } from "./draft.ts"
import { letterOf } from "./paper-questions.tsx"
import { QuestionImage } from "./question-image.tsx"

const t = scope(courses, "catalog.courses.sheets")
const session = scope(sessions, "assessment.exercise_sessions")

type QuestionProps = {
  question: FillQuestion
  draft: ExerciseDraft
  /** Le début des identifiants de la page : l'exercice et le rang de la question. */
  domId: string
}

/** `catalog/courses/sheets/_question` : une question à remplir, et son verdict une fois corrigée ; jamais la bonne réponse ici. */
export function Question({ question, draft, domId }: QuestionProps) {
  const { kind, content, unit, expected, verdict } = question
  const instruction = expected === null ? undefined : `question-${domId}-instruction`
  const Fields = question.play && KIND_FIELDS[question.play.kind]
  return (
    <div className="ps-question">
      <QuestionImage image={question.image} />
      <div className="ps-question-row">
        <span className="ps-question-label">
          {kind !== "other" && <span className="ps-tag">{t(`.kinds.${kind}`)}</span>}{" "}
          <MathText text={`${letterOf(question)}. ${unwrapParagraph(content).replace(FillBlank.MARKER, "…")}`} />
        </span>
        {kind === "true_false" && (
          <div className="ps-choices-vf" role="radiogroup" aria-label={plainMarkup(content)}>
            <Choices question={question} draft={draft} look="ps-choice-vf" />
          </div>
        )}
        {kind === "fill_in" && <TextField question={question} draft={draft} domId={domId} />}
        {kind === "calculation" && (
          <div className="ps-numeric">
            <TextField question={question} draft={draft} domId={domId} />
            {unit && <span>{unit}</span>}
          </div>
        )}
      </div>
      {kind === "mcq" && (
        <>
          {expected !== null && (
            <p id={instruction} className="ps-instruction">
              {t(".choose_count", { count: expected })}
            </p>
          )}
          {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: role vaut radiogroup ou group, qui portent tous deux un nom */}
          <div
            className="ps-choices"
            role={expected === null ? "radiogroup" : "group"}
            aria-label={plainMarkup(content)}
            aria-describedby={instruction}
          >
            <Choices question={question} draft={draft} look="ps-choice" />
          </div>
        </>
      )}
      {question.play && Fields && (
        <div className="ps-play">
          <Fields name={fieldOf(question)} question={question.play} number={`s${domId}`} />
        </div>
      )}
      {verdict && draft.checked && (
        <span className={cx("ps-verdict", verdict !== "correct" && "ps-verdict--wrong")}>{t(`.verdict.${verdict}`)}</span>
      )}
    </div>
  )
}

const fieldOf = ({ number }: FillQuestion): string => `copy[answers][${number}]`

const Choices = ({ question, draft, look }: Omit<QuestionProps, "domId"> & { look: "ps-choice" | "ps-choice-vf" }) =>
  question.choices.map((choice) => (
    <Choice
      key={choice.index}
      choice={choice}
      field={fieldOf(question)}
      look={look}
      role={question.expected === null ? "radio" : "checkbox"}
      picked={draft.isPicked(question, choice.index)}
      onPick={() => draft.pick(question, choice.index)}
    />
  ))

/** Le champ d'un texte à trous ou d'un calcul ; rempli, il prend le trait épais de la maquette. */
function TextField({ question, draft, domId }: QuestionProps) {
  const calculation = question.kind === "calculation"
  const value = draft.textOf(question)
  return (
    <input
      type="text"
      name={`${fieldOf(question)}[response_text]`}
      id={`q${domId}-response_text`}
      className={cx("ps-input", calculation && "ps-input--num", value.trim() !== "" && "ps-input--filled")}
      value={value}
      onChange={(event) => draft.type(question, event.currentTarget.value)}
      placeholder={calculation ? undefined : "…"}
      inputMode={calculation ? "decimal" : undefined}
      autoComplete="off"
      autoCapitalize={calculation ? undefined : "off"}
      spellCheck={false}
      readOnly={draft.checked}
      maxLength={RESPONSE_TEXT_MAX}
      aria-label={plainMarkup(question.content).replace(FillBlank.MARKER, session(".kinds.fill_blank.blank"))}
    />
  )
}
