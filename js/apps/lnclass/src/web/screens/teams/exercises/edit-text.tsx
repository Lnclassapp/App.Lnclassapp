import { Exercise } from "@lnclass/domain/assessment/entities/exercise"
import { CorrectExerciseText } from "@lnclass/domain/assessment/use-cases/correct-exercise-text"
import { useState } from "react"
import type { AnswerTextModel, ExerciseTextModel, ExerciseTextRefusal, QuestionTextModel } from "#contracts/teams/exercises.ts"
import exercises from "#i18n/generated/teams/exercises.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { useForm } from "#web/lib/forms.ts"
import { ContentWindow } from "../content-window.tsx"
import { TextCorrectionField } from "../text-correction-helper.ts"

const t = scope(exercises, "teams.exercises.edit_text")
const SCOPE = "exercise_text"
const { TEXT_MAX, HINT_MAX, ANSWER_MAX } = CorrectExerciseText

const refusedExercise = (data: unknown): ExerciseTextModel | null =>
  typeof data === "object" && data !== null && "exercise" in data ? (data as ExerciseTextRefusal).exercise : null

/** Le texte d'un exercice, bonnes réponses comprises ; ni question ni proposition ajoutée ou retirée. */
export function EditExerciseText(loaded: ExerciseTextModel) {
  // Un refus rend l'exercice relu : ses questions ont pu changer ; ce qui est saisi dans les autres champs reste.
  const [reread, setReread] = useState<ExerciseTextModel | null>(null)
  const { publicId, status, title, statement, hint, questions } = reread ?? loaded
  return (
    <ContentWindow
      id="exercise-text-modal"
      home={`/exercises/${publicId}`}
      form="exercise-text-form"
      title={t(".title")}
      status={status}
      notice={t(".notice")}
      submit={t(".submit")}
      cancel={t(".cancel")}
    >
      <ActionForm
        id="exercise-text-form"
        action={`/teams/exercises/${publicId}/texte`}
        method="patch"
        scope={SCOPE}
        className="space-y-5"
        onSuccess={() => setReread(null)}
        onFailure={({ data }) => setReread((before) => refusedExercise(data) ?? before)}
      >
        <Alert />
        <TextCorrectionField
          errorKey="title"
          id={`${SCOPE}_title`}
          name={`${SCOPE}[title]`}
          label={t(".exercise_title")}
          value={title}
          singleLine
          maxLength={Exercise.TITLE_MAX}
        />
        <TextCorrectionField
          errorKey="statement"
          id={`${SCOPE}_statement`}
          name={`${SCOPE}[statement]`}
          label={t(".statement")}
          value={statement}
          rows={4}
        />
        <TextCorrectionField
          errorKey="hint"
          id={`${SCOPE}_hint`}
          name={`${SCOPE}[hint]`}
          label={t(".hint")}
          value={hint}
          rows={2}
          maxLength={Exercise.HINT_MAX}
        />
        {questions.map((question, index) => (
          <QuestionFields key={question.key} question={question} number={index + 1} />
        ))}
      </ActionForm>
    </ContentWindow>
  )
}

function QuestionFields({ question, number }: { question: QuestionTextModel; number: number }) {
  const { errors } = useForm()
  const error = errors[`questions.${number}`]?.[0]
  const base = `${SCOPE}[questions][${question.key}]`
  const dom = `${SCOPE}_question_${question.key}`
  return (
    <fieldset className="space-y-3 rounded-ln border border-line p-4" aria-describedby={error && `${dom}_error`}>
      <legend className="px-1 text-sm font-medium text-ink">{t(".question", { number })}</legend>
      {error && (
        <p id={`${dom}_error`} role="alert" className="text-sm font-medium text-error">
          {error}
        </p>
      )}
      <TextCorrectionField
        id={`${dom}_content`}
        name={`${base}[content]`}
        label={t(".content")}
        value={question.content}
        maxLength={TEXT_MAX}
      />
      {question.answers.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-ink">{t(".answers")}</p>
          {question.answers.map((answer, index) => (
            <AnswerFields
              key={answer.key}
              answer={answer}
              type={question.type}
              base={base}
              dom={`${dom}_answer_${answer.key}`}
              number={index + 1}
            />
          ))}
        </div>
      )}
      <TextCorrectionField
        id={`${dom}_explanation`}
        name={`${base}[explanation]`}
        label={t(".explanation")}
        value={question.explanation}
        maxLength={TEXT_MAX}
      />
      <TextCorrectionField
        id={`${dom}_hint`}
        name={`${base}[hint]`}
        label={t(".question_hint")}
        value={question.hint}
        rows={2}
        maxLength={HINT_MAX}
      />
    </fieldset>
  )
}

type AnswerFieldsProps = { answer: AnswerTextModel; type: string; base: string; dom: string; number: number }

const AnswerFields = ({ answer, type, base, dom, number }: AnswerFieldsProps) => (
  <div className="flex items-start gap-3">
    <RightAnswer answer={answer} type={type} base={base} dom={dom} number={number} />
    <div className="min-w-0 flex-1 space-y-2">
      <TextCorrectionField
        id={`${dom}_content`}
        name={`${base}[answers][${answer.key}][content]`}
        label={t(".answer", { number })}
        value={answer.content}
        singleLine
        maxLength={ANSWER_MAX}
      />
      {answer.matchContent !== null && (
        <TextCorrectionField
          id={`${dom}_match`}
          name={`${base}[answers][${answer.key}][match_content]`}
          label={t(".match", { number })}
          value={answer.matchContent}
          singleLine
          maxLength={ANSWER_MAX}
        />
      )}
    </div>
  </div>
)

/** Une seule juste, une par case d'une liste, ou plusieurs ; pour les autres types, la proposition est la réponse : rien à cocher. */
function RightAnswer({ answer, type, base, dom, number }: AnswerFieldsProps) {
  const control = {
    id: `${dom}_key`,
    defaultChecked: answer.correct,
    className: "mt-10 size-5 shrink-0 accent-brand",
    "aria-label": t(".key", { number }),
  }
  if (type === "true_false" || type === "single_choice") return <input {...control} type="radio" name={`${base}[key]`} value={answer.key} />
  if (type === "select") return <input {...control} type="radio" name={`${base}[keys][${answer.blank}]`} value={answer.key} />
  if (!type.startsWith("multiple_correct")) return null
  const name = `${base}[answers][${answer.key}][correct]`
  return (
    <>
      <input type="hidden" name={name} value="0" autoComplete="off" />
      <input {...control} type="checkbox" name={name} value="1" />
    </>
  )
}
