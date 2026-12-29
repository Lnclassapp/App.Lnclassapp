import type { ExerciseModel, SheetQuestion } from "#contracts/assessment/exercises.ts"
import cards from "#i18n/generated/assessment/exercise_cards.ts"
import messages from "#i18n/generated/assessment/exercises.ts"
import offline from "#i18n/generated/shared/offline.ts"
import { l, numberWithPrecision, scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Dropdown } from "#web/components/dropdown.tsx"
import { Icon } from "#web/components/icon.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { MathText, SimpleFormat } from "#web/components/rich-html.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { ContentStatusPanel, ContentTransitionItems } from "#web/screens/catalog/content-status-helper.ts"
import { useStart } from "#web/screens/offline/use-start.ts"
import examSheet from "#web/styles/generated/exam_sheet.css?url"
import { Figure } from "../../catalog/figures/figure.tsx"
import { Toggle } from "../../classroom/assignments/toggle.tsx"
import { MedalTag } from "../badges-helper.ts"
import { BLANK_MARKER } from "../blanks-helper.ts"
import { Blocks } from "../statement-blocks/blocks.tsx"
import { SHEET_KINDS } from "./sheet-kinds/index.tsx"
import { Solution } from "./solution.tsx"

const t = scope(messages, "assessment.exercises.show")
const tCard = scope(cards, "assessment.exercises.show")
const tOffline = scope(offline, "offline.start")
/** Leur bonne réponse se lit ailleurs : sur la proposition marquée, ou dans l'explication. */
const WITHOUT_SOLUTION = ["choice", "select", "written", "notebook"]

/** AS-02 : le sujet d'un exercice, la feuille telle qu'on la distribuerait en classe. */
export function ExerciseShow(exercise: ExerciseModel) {
  const { title, course, essential, questions, progress, targets } = exercise
  return (
    <Shell title={t(".page_title", { title })} navKey="courses">
      <link rel="stylesheet" href={examSheet} precedence="default" />
      <div className="exam-sheet">
        {/* ADR-0113 §4.3 : ouvrir la leçon retient la lecture des notions ; un lien préchargé ne la retiendrait pas. */}
        <BackLink
          label={course.name}
          href={`/courses/${course.slug}#${essential ? `notion-${essential.slug}` : "toute-la-lecon"}`}
          preload={false}
        />
        <div className="sheet-cahier mx-auto w-full max-w-180 space-y-6">
          <Header {...exercise} />
          {questions.length === 0 ? (
            <div id="exercise_questions_empty">
              <EmptyState title={t(".no_questions")} icon="question-mark-circle" />
            </div>
          ) : (
            <Sheet {...exercise} />
          )}
          {progress && questions.length > 0 && <Actions exercisePublicId={exercise.publicId} progress={progress} />}
          {targets && <Assign {...exercise} targets={targets} />}
        </div>
      </div>
    </Shell>
  )
}

const Header = ({ publicId, title, type, essential, questions, scale, status }: ExerciseModel) => (
  <>
    <header id="exam-header" className="exam-header">
      <span>{t(".exam_kind")}</span>
      <span className="exam-header-brand">{t(".exam_brand")}</span>
    </header>
    <header id="exercise_header" className="space-y-3">
      <h1 className="exam-title">{title}</h1>
      <p id="exam-instructions" className="exam-instructions">
        {t(".questions", { count: questions.length })}
        {scale !== null &&
          t(".scale", { count: scale, points: numberWithPrecision(scale, { precision: 1, stripInsignificantZeros: true }) })}
      </p>
      <p id="exercise_context" className="text-sm text-mute">
        {essential ? essential.name : t(".lesson_wide")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={type === "evaluation" ? "brand" : "info"}>{t.dynamic(`.exercise_types.${type}`)}</Badge>
      </div>
      {status && (
        <div className="flex flex-wrap items-center gap-2">
          <ContentStatusPanel type="exercise" contentKey={publicId} status={status} />
          <Dropdown label={t(".actions", { name: title })} id="exercise-actions-menu" fixed>
            <ContentTransitionItems type="exercise" contentKey={publicId} status={status} />
          </Dropdown>
        </div>
      )}
    </header>
  </>
)

/** UDR-0145 §3.3 : une région sans cadre ; l'énoncé a sa carte, chaque question la sienne. */
const Sheet = ({ statement, statementBlocks, figure, questions }: ExerciseModel) => (
  <section id="exercise-sheet" aria-labelledby="sheet_title" className="space-y-4" data-bleed-keep="">
    <h2 id="sheet_title" className="sr-only">
      {t(".sheet_title")}
    </h2>
    {(statement || statementBlocks.length > 0 || figure) && (
      <Card padding="lg" id="exercise_statement_card">
        {statement && (
          <div id="exercise_statement" className="max-w-prose text-ink">
            <SimpleFormat text={statement} />
          </div>
        )}
        {statementBlocks.length > 0 && (
          <div id="exercise_statement_blocks" className="mt-4 space-y-4">
            <Blocks blocks={statementBlocks} />
          </div>
        )}
        {figure && (
          <div id="exercise_figure" className="mt-4">
            <Figure {...figure} frame="app" />
          </div>
        )}
      </Card>
    )}
    <ol id="exercise_questions" className="list-none space-y-4">
      {questions.map((question) => (
        <Question key={question.number} question={question} />
      ))}
    </ol>
  </section>
)

function Question({ question }: { question: SheetQuestion }) {
  const { number, kind, type, content, image, correction } = question
  const Fields = SHEET_KINDS[kind]
  const hasBlank = kind === "fill_blank" || kind === "select"
  return (
    <li id={`sheet-question-${number}`} className="question rounded-card border border-line bg-white p-4 shadow-card sm:p-6">
      <div className="mb-3 flex items-center gap-2">
        <span
          className="grid size-8 place-items-center rounded-full bg-brand-soft text-sm font-medium text-brand-strong tabular-nums"
          aria-hidden="true"
        >
          {number}
        </span>
        <span id={`sheet-question-${number}-format`} className="text-meta text-mute">
          {tCard.dynamic(`.question_formats.${type}`)}
        </span>
      </div>
      <p className="font-medium whitespace-pre-line text-ink">
        <span className="sr-only">{tCard(".question_number", { number })}</span>
        <MathText text={hasBlank ? content.replace(BLANK_MARKER, "……………") : content} />
      </p>
      {image && (
        <img
          src={`/images/questions/${image.publicId}`}
          alt={image.alt ?? ""}
          width={image.width}
          height={image.height}
          loading="lazy"
          decoding="async"
          className="mt-3 h-auto max-h-72 w-full rounded-ln bg-mist object-contain"
        />
      )}
      <div className="mt-3">
        <Fields question={question} />
      </div>
      {correction && !WITHOUT_SOLUTION.includes(kind) && (
        <div className="mt-3" data-correct="">
          <Solution question={{ kind, answers: correction.answers, numericTolerance: correction.numericTolerance }} />
        </div>
      )}
      {correction?.explanation?.trim() && (
        <div className="mt-3 flex gap-2 rounded-ln bg-info-soft px-3 py-2 text-sm text-ink">
          <Icon name="light-bulb" variant="mini" className="mt-0.5 text-info" />
          <MathText as="p" className="min-w-0 flex-1 whitespace-pre-line" text={correction.explanation} />
        </div>
      )}
    </li>
  )
}

type ActionsProps = { exercisePublicId: string; progress: NonNullable<ExerciseModel["progress"]> }

/** Collé en bas au téléphone ; une seule action principale (UDR-0138 §3.1). */
function Actions({ exercisePublicId, progress: { startedSessionPublicId, isDone, best, resumeAt } }: ActionsProps) {
  return (
    <footer
      id="exercise_actions"
      className="sticky bottom-0 z-10 -mx-gutter space-y-3 bg-paper px-gutter pt-4 pb-safe-action min-[700px]:mx-0 min-[700px]:px-0"
    >
      {startedSessionPublicId ? (
        <>
          <Button href={`/sessions/${startedSessionPublicId}`} size="lg" full iconEnd="arrow-right">
            {t(".resume")}
          </Button>
          {!resumeAt && (
            <ActionForm action={`/exercises/${exercisePublicId}/sessions`} id="restart-exercise-form">
              <input type="hidden" name="restart" value="true" autoComplete="off" />
              <Button type="submit" variant="secondary" size="lg" full>
                {t(".restart")}
              </Button>
            </ActionForm>
          )}
        </>
      ) : (
        <>
          {!resumeAt && <StartForm exercisePublicId={exercisePublicId} isDone={isDone} />}
          {best && (
            <p id="exercise_best" className="text-center text-sm text-mute">
              {t(".best")} <MedalTag level={best.level} size="size-4" />
            </p>
          )}
        </>
      )}
      {/* ADR-0115 : la pause dit l'heure de reprise, sans bouton qu'on ne peut pas presser. */}
      {resumeAt && (
        <p id="exercise_paused" className="text-center text-sm text-mute">
          {t(".paused", { time: l(resumeAt, "hour_minute") })}
        </p>
      )}
    </footer>
  )
}

/** UDR hors-connexion §3.3 : en ligne, le paquet de corrigé se range ; hors ligne, la copie sans réseau, ou un bouton désactivé. */
function StartForm({ exercisePublicId, isDone }: { exercisePublicId: string; isDone: boolean }) {
  const { isAvailable, go } = useStart(exercisePublicId)
  const button = { type: "submit", size: "lg", full: true, disabled: !isAvailable, "aria-disabled": !isAvailable } as const
  return (
    <ActionForm action={`/exercises/${exercisePublicId}/sessions`} id="start-exercise-form" onSubmit={go}>
      {isDone ? (
        <Button {...button} icon="arrow-path">
          {t(".redo")}
        </Button>
      ) : (
        <Button {...button} iconEnd="arrow-right">
          {t(".start")}
        </Button>
      )}
      <p hidden={isAvailable} id="offline-start-unavailable" className="mt-2 text-sm text-mute">
        {tOffline(".unavailable")}
      </p>
    </ActionForm>
  )
}

/** UDR-0077 §3.3 : la ligne compacte de la fiche, une par classe. */
const Assign = ({ publicId, title, targets }: ExerciseModel & { targets: NonNullable<ExerciseModel["targets"]> }) => (
  <Card title={t(".assign_title")} icon="user-group" id="exercise_assign">
    {targets.classrooms.length > 0 ? (
      <ul className="-mx-1 divide-y divide-line rounded-ln border border-line" aria-label={t(".assign_targets", { title })}>
        {targets.classrooms.map((classroom) => (
          <li key={classroom.publicId}>
            <Toggle
              classroomPublicId={classroom.publicId}
              assignableType="Exercise"
              assignableKey={publicId}
              assignableName={title}
              classroomName={classroom.name}
              assignmentPublicId={classroom.assignmentPublicId}
              dueOn={classroom.dueOn}
              needsSessionDays={classroom.needsSessionDays}
              compact
            />
          </li>
        ))}
      </ul>
    ) : (
      <p id="exercise_assign_none" className="text-sm text-mute">
        {t(".assign_none", { level: targets.level })}
      </p>
    )}
  </Card>
)
