import { useState } from "react"
import type { CopyModel, CopyQuestion } from "#contracts/assessment/exercise-sessions.ts"
import type { OpenedHintModel } from "#contracts/assessment/hints.ts"
import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope, toSentence } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { MathText, SimpleFormat } from "#web/components/rich-html.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useAction } from "#web/lib/use-action.ts"
import examSheet from "#web/styles/generated/exam_sheet.css?url"
import { Figure } from "../../catalog/figures/figure.tsx"
import { BLANK_MARKER } from "../blanks-helper.ts"
import { answerName, answersIn, type Draft } from "../copy-sheet.ts"
import { Hint } from "../hints/hint.tsx"
import { Blocks } from "../statement-blocks/blocks.tsx"
import { CONFIRM_DIALOG, useCopy } from "../use-copy.ts"
import { KIND_FIELDS } from "./kinds/index.tsx"

const t = scope(messages, "assessment.exercise_sessions.show")
const kinds = scope(messages, "assessment.exercise_sessions.kinds")

/** La copie de l'élève : le sujet, toutes les questions, « Vérifier ma copie ». Ni barème, ni correction. */
export function ExerciseSessionShow(play: CopyModel) {
  const { questions, sessionPublicId } = play
  const total = questions.filter(({ counted }) => counted).length
  const copy = useCopy({ sessionPublicId, total })
  return (
    <Shell title={t(".page_title", { title: play.exerciseTitle })} navKey="courses">
      <link rel="stylesheet" href={examSheet} precedence="default" />
      <div className="exam-sheet">
        <BackLink label={play.exerciseTitle} href={`/exercises/${play.exercisePublicId}`} />
        <div className="sheet-cahier mx-auto w-full max-w-180">
          <header id="exam-header" className="exam-header">
            <span>{t(".exam_kind")}</span>
            <span className="exam-header-brand">{t(".exam_brand")}</span>
          </header>
          <h1 className="exam-title">{play.exerciseTitle}</h1>
          <p id="exam-instructions" className="exam-instructions mb-4">
            {t(".questions", { count: questions.length })}
          </p>
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-paper py-3">
            <p id="copy-counter" className="text-sm font-medium text-ink tabular-nums" aria-live="polite">
              {t(".counter", { answered: copy.answered, total })}
            </p>
            <a
              href="#copy-statement"
              className="inline-flex min-h-tap items-center gap-1.5 text-sm font-medium text-brand-strong underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
            >
              <Icon name="document-text" variant="mini" size="sm" />
              {t(".review_statement")}
            </a>
          </div>
          {questions.some(({ hasHint }) => hasHint) && <p className="mb-4 text-sm text-mute">{t(".hint_notice")}</p>}
          <Statement {...play} />

          <form
            id="copy-form"
            ref={copy.form}
            action={`/sessions/${sessionPublicId}/copy`}
            method="post"
            noValidate
            data-action-form=""
            aria-busy={copy.isSending || undefined}
            onSubmit={copy.submit}
            onInput={copy.save}
            onChange={copy.save}
          >
            {Object.keys(copy.errors).length > 0 && (
              <div
                id="copy-errors"
                ref={copy.alert}
                role="alert"
                tabIndex={-1}
                className="mb-6 rounded-card bg-warning-soft px-4 py-3 text-sm font-medium text-warning"
              >
                <ul className="space-y-1">
                  {Object.entries(copy.errors).map(([number, problem = []]) => (
                    <li key={number}>
                      {number === "base" ? (
                        toSentence(problem)
                      ) : (
                        <a href={`#question-${number}`} className="underline">
                          {t(".question", { number })} : {toSentence(problem)}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Un brouillon retrouvé remonte les champs, qui repartent de ses valeurs. */}
            <ol key={copy.draft ? "draft" : "blank"} className="list-none space-y-6">
              {questions.map((question) => (
                <li key={question.number} id={`question-${question.number}`}>
                  <Question
                    question={question}
                    sessionPublicId={sessionPublicId}
                    draft={copy.draft}
                    problem={copy.errors[question.number] ?? null}
                  />
                </li>
              ))}
            </ol>

            <div className="sticky bottom-0 z-10 -mx-gutter mt-6 bg-paper px-gutter pt-4 pb-safe-action min-[700px]:mx-0 min-[700px]:px-0">
              <p className="mb-3 text-sm text-mute">{t(".lock_warning")}</p>
              <Button type="submit" size="lg" full disabled={copy.isSending}>
                {copy.isSending ? t(".submitting") : t(".submit")}
              </Button>
            </div>

            <Modal
              id={CONFIRM_DIALOG}
              title={t(".confirm_title")}
              size="sm"
              placement="phone_sheet"
              describedBy="copy-missing"
              onClose={copy.closed}
              footer={
                <>
                  <Button type="submit" className="w-full sm:w-auto" disabled={copy.isSending} onClick={copy.confirm}>
                    {t(".confirm")}
                  </Button>
                  <ModalClose variant="secondary" className="w-full sm:w-auto">
                    {t(".keep_going")}
                  </ModalClose>
                </>
              }
            >
              <p id="copy-missing" className="text-ink">
                {copy.missing > 0 && t(".missing", { count: copy.missing })}
              </p>
            </Modal>
          </form>
        </div>
      </div>
    </Shell>
  )
}

const Statement = ({ statement, statementBlocks, figure }: CopyModel) => (
  <details id="copy-statement" open className="mb-6 rounded-card border border-line bg-white p-5 shadow-card">
    <summary className="min-h-tap cursor-pointer font-display text-lg font-medium">{t(".statement")}</summary>
    <SimpleFormat className="mt-3 max-w-prose text-ink" text={statement} />
    {statementBlocks.length > 0 && (
      <div id="copy-statement-blocks" className="mt-4 space-y-4">
        <Blocks blocks={statementBlocks} />
      </div>
    )}
    {figure && (
      <div id="copy-statement-figure" className="mt-4">
        <Figure {...figure} frame="app" />
      </div>
    )}
  </details>
)

/** Une phrase à champs remplace l'énoncé : la légende est alors la consigne (UDR-0087 §3.4). */
function legendOf({ kind, content, blanks }: CopyQuestion): string {
  if (kind === "fill_blank" || (kind === "numeric" && blanks > 1)) return kinds(".fill_blank.legend")
  if (kind === "select" && content.includes(BLANK_MARKER)) return kinds(".select.legend")
  return content
}

type QuestionProps = { question: CopyQuestion; sessionPublicId: string; draft: Draft | null; problem: readonly string[] | null }

function Question({ question, sessionPublicId, draft, problem }: QuestionProps) {
  const { number, image } = question
  const Fields = KIND_FIELDS[question.kind]
  return (
    <Card data-counted={question.counted ? "" : undefined}>
      {image && (
        <img
          src={`/images/questions/${image.publicId}`}
          alt={image.alt ?? ""}
          width={image.width}
          height={image.height}
          loading="lazy"
          decoding="async"
          className="mb-4 h-auto max-h-72 w-full rounded-ln bg-mist object-contain"
        />
      )}
      <fieldset
        className="min-w-0 space-y-4"
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `question-${number}-error` : undefined}
      >
        <legend className="mb-2">
          <span className="block text-xs font-medium tracking-wide text-mute uppercase">{t(".question", { number })}</span>
          <MathText
            className="mt-1 block font-display text-xl font-medium text-balance whitespace-pre-line text-ink"
            text={legendOf(question)}
          />
        </legend>
        <Fields question={question} name={answerName(number)} number={number} values={draft ? answersIn(draft)[number] : undefined} />
      </fieldset>
      {question.hasHint && (
        <div className="mt-4">
          <HintSlot question={question} sessionPublicId={sessionPublicId} />
        </div>
      )}
      {problem && (
        <p id={`question-${number}-error`} className="mt-3 flex items-start gap-2 text-sm font-medium text-warning">
          <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
          {toSentence(problem)}
        </p>
      )}
    </Card>
  )
}

/** Le texte n'arrive qu'après l'ouverture enregistrée ; l'envoi ne touche pas à la copie. */
function HintSlot({ question, sessionPublicId }: Pick<QuestionProps, "question" | "sessionPublicId">) {
  const [opened, setOpened] = useState<string | null>(null)
  const { run, pending } = useAction<OpenedHintModel>({
    onSuccess: ({ hint }) => {
      setOpened(hint)
      return false
    },
  })
  const hint = opened ?? question.hint
  if (hint !== null) return <Hint number={question.number} hint={hint} />
  return (
    <Button
      variant="ghost"
      size="sm"
      icon="light-bulb"
      disabled={pending}
      onClick={() => run(`/exercise_sessions/${sessionPublicId}/hints`, { body: { number: question.number } })}
    >
      {t(".hint_button")}
    </Button>
  )
}
