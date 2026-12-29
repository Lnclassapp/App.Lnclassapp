import type { ReactNode } from "react"
import type { AnswerKeyAnswer, AnswerKeyExercise, AnswerKeyModel, AnswerKeyQuestion } from "#contracts/teams/answer-keys.ts"
import sessions from "#i18n/generated/assessment/exercise_sessions.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import answerKeys from "#i18n/generated/teams/answer_keys.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"
import { BackLink, PageHeader } from "#web/components/page-header.tsx"
import { MathText, SimpleFormat } from "#web/components/rich-html.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { unwrapParagraph } from "#web/lib/editor-markup.ts"
import { Blocks } from "#web/screens/assessment/statement-blocks/blocks.tsx"
import { ContentStatusBadge } from "#web/screens/catalog/content-status-helper.ts"
import { Figure } from "#web/screens/catalog/figures/figure.tsx"

const t = scope(answerKeys, "teams.answer_keys.show")
const tSession = scope(sessions, "assessment.exercise_sessions.show")
const tCourse = scope(courses, "catalog.courses.show")

const isPresent = (text: string | null): text is string => text !== null && text.trim() !== ""

/** Le corrigé d'une leçon, pour l'équipe : tous ses exercices, bonnes réponses et corrections, en lecture seule et sans aucun point. */
export function AnswerKey({ courseSlug, courseName, status, questionsCount, exercises }: AnswerKeyModel) {
  const lessonWide = exercises.filter(({ essentialName }) => essentialName === null)
  return (
    <Shell title={t(".page_title", { name: courseName })} navKey="courses">
      <div className="mx-auto w-full max-w-180 space-y-6">
        <div className="print:hidden">
          <BackLink label={courseName} href={`/courses/${courseSlug}`} />
        </div>
        <PageHeader title={t(".title", { name: courseName })}>
          <ContentStatusBadge status={status} />
        </PageHeader>
        <p className="text-mute">{t(".summary", { count: exercises.length, questions: t(".questions", { count: questionsCount }) })}</p>
        {exercises.length === 0 && <EmptyState title={t(".empty")} icon="clipboard-document-check" />}
        {exercises.map((exercise) => (
          <ExerciseKey
            key={exercise.publicId}
            exercise={exercise}
            group={
              exercise.essentialName ??
              t(".lesson_wide", { group: tCourse(".lesson_wide_title"), number: lessonWide.indexOf(exercise) + 1 })
            }
          />
        ))}
      </div>
    </Shell>
  )
}

function ExerciseKey({ exercise, group }: { exercise: AnswerKeyExercise; group: string }) {
  const { publicId, title, statement, statementBlocks, figure, questions } = exercise
  const headingId = `exercise-title-${publicId}`
  return (
    <section id={`exercise-${publicId}`} className="print:break-inside-avoid" aria-labelledby={headingId}>
      <Card>
        <MathText as="p" text={group} className="text-xs uppercase tracking-wide text-mute" />
        <MathText as="h2" id={headingId} text={title} className="font-display text-lg font-medium" />
        <div className="mt-2 space-y-3 text-ink">
          {isPresent(statement) && <SimpleFormat className="max-w-prose" text={statement} />}
          {statementBlocks.length > 0 && (
            <div className="space-y-4">
              <Blocks blocks={statementBlocks} />
            </div>
          )}
          {figure && <Figure {...figure} frame="app" />}
        </div>
        <ol className="mt-4 list-none space-y-5">
          {questions.map((question) => (
            <QuestionKey key={question.position} question={question} />
          ))}
        </ol>
      </Card>
    </section>
  )
}

function QuestionKey({ question }: { question: AnswerKeyQuestion }) {
  const { position, content, kind, explanation, hint } = question
  const isWritten = kind === "written" || kind === "notebook"
  return (
    <li>
      {/* Les retours à la ligne sont ceux de Rails : whitespace-pre-line les montre autour de l'énoncé. */}
      <p className="font-medium whitespace-pre-line text-ink">
        {"\n"}
        <span className="tabular-nums">{t(".question_heading", { number: position })}</span>
        {"\n"}
        <MathText text={content} className="block font-normal" />
        {"\n"}
      </p>
      <RightAnswers question={question} />
      {isPresent(hint) && (
        <MathText as="p" className="mt-2 text-sm text-mute" text={tSession(".hint_text", { text: unwrapParagraph(hint) })} />
      )}
      {isPresent(explanation) && !isWritten && (
        <Explanation title={t(".correction")} text={explanation} className="mt-3 rounded-card bg-mist p-3" />
      )}
    </li>
  )
}

const Explanation = ({ title, text, className }: { title: string; text: string; className: string }) => (
  <div className={className}>
    <p className="text-sm font-medium text-ink">{title}</p>
    <MathText as="p" className="mt-1 whitespace-pre-line text-ink" text={text} />
  </div>
)

/** Selon le type : chaque case et ses réponses acceptées, la valeur attendue, le corrigé type, ou toutes les propositions. */
function RightAnswers({ question }: { question: AnswerKeyQuestion }) {
  const { kind, unit, tolerance, explanation, blanks } = question
  const [answers = []] = blanks
  const unitSuffix = kind === "numeric" && isPresent(unit) ? ` ${unit}` : ""
  if (blanks.length > 1) return <Blanks question={question} unitSuffix={unitSuffix} />
  if (kind === "numeric")
    return (
      <p className="mt-2 flex items-center gap-1.5 text-success">
        <RightMark />
        <span className="text-ink">
          {t(".expected_value")} :{" "}
          <strong>
            <MathText text={`${unwrapParagraph(answers[0]?.content ?? "")}${unitSuffix}`} />
          </strong>{" "}
          {tolerance && `(${t(".tolerance", { tolerance })})`}
        </span>
      </p>
    )
  if (kind === "written" || kind === "notebook")
    return isPresent(explanation) && <Explanation title={t(".model_answer")} text={explanation} className="mt-2 rounded-card bg-mist p-3" />
  return (
    <AnswerList
      className="mt-2 space-y-1"
      answers={answers}
      textOf={({ content, matchContent }) =>
        isPresent(matchContent) ? `${unwrapParagraph(content)} → ${unwrapParagraph(matchContent ?? "")}` : content
      }
    />
  )
}

const Blanks = ({ question: { position, kind, tolerance, blanks }, unitSuffix }: { question: AnswerKeyQuestion; unitSuffix: string }) => (
  <>
    <ol className="mt-2 space-y-2">
      {blanks.map((answers, at) => {
        const label = tSession(".blank_label", { index: at + 1, number: position })
        return (
          <li key={label}>
            <p className="text-sm font-medium text-mute">{label}</p>
            <AnswerList className="space-y-1" answers={answers} textOf={({ content }) => `${unwrapParagraph(content)}${unitSuffix}`} />
          </li>
        )
      })}
    </ol>
    {kind === "numeric" && tolerance && <p className="mt-1 text-sm text-mute">{t(".tolerance", { tolerance })}</p>}
  </>
)

type AnswerListProps = { answers: readonly AnswerKeyAnswer[]; textOf: (answer: AnswerKeyAnswer) => string; className: string }
const AnswerList = ({ answers, textOf, className }: AnswerListProps) => (
  <ul className={className}>
    {answers.map((answer, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: liste en lecture seule, deux réponses peuvent avoir le même texte
      <li key={index} className={cx("flex items-start gap-1.5", answer.correct ? "text-ink" : "text-mute")}>
        {answer.correct ? <RightMark className="mt-0.5 text-success" /> : <span className="size-4 shrink-0" aria-hidden="true" />}
        <MathText text={textOf(answer)} />
      </li>
    ))}
  </ul>
)

/** La coche à l'œil, « Bonne réponse » à l'oreille. */
const RightMark = ({ className }: { className?: string }): ReactNode => (
  <>
    <Icon name="check-circle" variant="mini" size="sm" className={className} />
    <span className="sr-only">{t(".right_answer")}</span>
  </>
)
