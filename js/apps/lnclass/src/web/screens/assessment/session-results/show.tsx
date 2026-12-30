import type { ReactNode } from "react"
import type { OwnerResult, ReaderResult, SessionResultModel } from "#contracts/assessment/session-results.ts"
import { sentence } from "#i18n/generated/_formats.ts"
import sessions from "#i18n/generated/assessment/exercise_sessions.ts"
import exercises from "#i18n/generated/assessment/exercises.ts"
import messages from "#i18n/generated/assessment/session_results.ts"
import offline from "#i18n/generated/shared/offline.ts"
import { l, numberWithPrecision, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { RevealMore, useReveal } from "#web/components/reveal.tsx"
import { MathText } from "#web/components/rich-html.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import examSheet from "#web/styles/generated/exam_sheet.css?url"
import { PushInvitation } from "../../communication/push-subscriptions/invitation.tsx"
import { badgeLabel, gradeText, nextMedal } from "../badges-helper.ts"
import { Blocks } from "../statement-blocks/blocks.tsx"
import { useConfetti } from "../use-confetti.ts"
import { SessionBadge } from "./badge.tsx"
import { GapOutcomeCard } from "./gap-outcome.tsx"
import { SessionProgress } from "./progress.tsx"
import { QuestionReview } from "./question-review.tsx"

const t = scope(messages, "assessment.session_results.show")
const tExercise = scope(exercises, "assessment.exercises.show")
const tSession = scope(sessions, "assessment.exercise_sessions.show")
const tOffline = scope(offline, "offline.teacher")
const REVIEW_STEP = 3
const formatPoints = (points: number): string => numberWithPrecision(points, { precision: 1, stripInsignificantZeros: true })

/**
 * AS-11 à AS-13 : le résultat d'une copie, la note, la médaille gagnée puis la correction question par question
 * (UDR-0207). L'élève lit aussi la prochaine médaille à viser ; l'enseignant et l'équipe, un compte de réponses justes.
 */
export function SessionResultShow(result: SessionResultModel) {
  const { exercise, statementBlocks, owner } = result
  useConfetti(owner?.cheer === "success")
  const hasStatement = statementBlocks.length > 0
  return (
    <Shell title={t(".page_title", { title: exercise.title })}>
      <link rel="stylesheet" href={examSheet} precedence="default" />
      <div className="exam-sheet">
        <div
          id="session_result_layout"
          className="sheet-cahier mx-auto grid w-full max-w-180 grid-cols-1 gap-6 lg:max-w-none lg:grid-cols-side-main lg:items-start"
        >
          <div
            id="session_result_side"
            className={cx("grid grid-cols-1 gap-4 lg:sticky lg:top-sticky-below-bar", hasStatement && "lg:row-span-2")}
          >
            <Summary {...result} />
            {result.weakNumbers.length > 0 && <ToReview {...result} />}
            {owner?.progress && <SessionProgress progress={owner.progress} />}
            <Next {...result} />
          </div>
          {hasStatement && (
            <section
              id="session_statement"
              aria-labelledby="session_statement_title"
              className="rounded-card border border-line bg-white p-5 shadow-card sm:p-6 lg:col-start-2"
            >
              <h2 id="session_statement_title" className="mb-3 font-display text-xl font-medium">
                {tSession(".statement")}
              </h2>
              <div className="space-y-4">
                <Blocks blocks={statementBlocks} />
              </div>
            </section>
          )}
          <Review {...result} />
        </div>
      </div>
    </Shell>
  )
}

/** String#sum de Ruby : la même copie garde sa phrase. */
const byteSum = (text: string): number => new TextEncoder().encode(text).reduce((sum, byte) => (sum + byte) % 65_536, 0)
function cheerFor({ cheer }: OwnerResult, sessionPublicId: string): string {
  const cheers = t.raw(".cheers")[cheer]
  return cheers[byteSum(sessionPublicId) % cheers.length] ?? ""
}

/** UDR-0207 : la note, puis son appréciation ; la médaille vient en récompense. Sans note, « À refaire » seul. */
function Summary(result: SessionResultModel) {
  const { sessionPublicId, exercise, gradeOn20, badgeLevel, earnedNow, appreciation, manualPoints, owner, reader } = result
  const points = reader?.points ?? null
  return (
    <section
      id="session_result"
      aria-labelledby="session_result_title"
      className="rounded-card border border-line bg-white p-5 text-center shadow-card sm:p-6"
    >
      <div className="flex flex-col items-center gap-3">
        {gradeOn20 !== null && (
          <p id="session_grade" className="flex flex-col items-center gap-1 animate-slide-up">
            <span className="text-2xs font-medium tracking-wide text-mute uppercase">{t(".grade")}</span>
            <span className="font-display text-5xl font-medium tracking-tight tabular-nums">{gradeText(gradeOn20)}</span>
          </p>
        )}
        <div className="space-y-2">
          <h1 id="session_result_title" className="font-display text-3xl font-medium tracking-tight">
            {t(`.headline.${appreciation}`)}
          </h1>
          {owner && <p className="text-ink text-balance">{cheerFor(owner, sessionPublicId)}</p>}
          {reader && <p className="font-medium text-ink">{t(".student", { name: reader.studentName })}</p>}
          <p className="text-sm text-mute">{t(".exercise", { title: exercise.title })}</p>
          {reader && <OfflineMarks {...reader} />}
        </div>
        <SessionBadge level={badgeLevel} earnedNow={earnedNow} />
      </div>
      {owner && <NextMedal level={badgeLevel} />}
      {reader && (
        <dl className="mt-6 grid grid-cols-1 gap-3">
          <div className="rounded-ln bg-mist px-3 py-3 text-center">
            <dt className="text-2xs font-medium tracking-wide text-mute uppercase">{t(".correct")}</dt>
            <dd className="mt-1 whitespace-nowrap font-medium tabular-nums">
              {t(".correct_value", { count: reader.correctCount, total: reader.questionCount })}
            </dd>
          </div>
        </dl>
      )}
      {(points || manualPoints > 0) && (
        <div id="session_points" className="mt-4 space-y-1 text-sm text-mute">
          {points && (
            <p>{t(".points_graded", { count: points.earned, points: formatPoints(points.earned), total: formatPoints(points.graded) })}</p>
          )}
          {manualPoints > 0 && <p>{t(".points_manual", { count: manualPoints, points: formatPoints(manualPoints) })}</p>}
        </div>
      )}
    </section>
  )
}

/** UDR hors-connexion §3.7 et §3.8 : une copie rendue hors ligne puis reçue ; un devoir commencé après la remise du corrigé. */
const OfflineMarks = ({ received, packDeliveredAt }: ReaderResult) => (
  <>
    {received && (
      <p id="session_offline_received" className="flex items-center justify-center gap-2 text-sm text-mute">
        <Icon name="cloud-arrow-up" size="sm" />
        <span>{tOffline(".received", { completed: l(received.completedAt, "short"), received: l(received.receivedAt, "short") })}</span>
      </p>
    )}
    {packDeliveredAt && (
      <p id="session_offline_pack_marker" className="flex items-center justify-center gap-2 text-sm text-warning">
        <Icon name="exclamation-triangle" size="sm" />
        <span>{tOffline(".pack_before", { delivered: l(packDeliveredAt, "short") })}</span>
      </p>
    )}
  </>
)

function NextMedal({ level }: { level: SessionResultModel["badgeLevel"] }) {
  const upcoming = nextMedal(level)
  if (upcoming)
    return (
      <p id="session_next_medal" className="mt-4 text-sm text-mute">
        {t(".next_medal", { medal: badgeLabel(upcoming) })}
      </p>
    )
  return (
    level === null && (
      <p id="session_no_medal" className="mt-4 text-sm text-mute text-balance">
        {t(".no_medal")}
      </p>
    )
  )
}

const lessonHref = ({ courseSlug, essential }: SessionResultModel): string =>
  `/courses/${courseSlug}#${essential ? `notion-${essential.slug}` : "toute-la-lecon"}`

/** UDR-0140 §3 : les questions corrigées automatiquement, fausses ou sans réponse. */
function ToReview(result: SessionResultModel) {
  const { weakNumbers, essential } = result
  const last = weakNumbers.length - 1
  const numbers: ReactNode = weakNumbers.map((number, rank) => (
    <span key={number}>
      {rank > 0 && (rank === last ? sentence.last_word_connector : sentence.words_connector)}
      <a href={`#question_review_${number}`} className="font-medium text-brand-strong underline">
        {number}
      </a>
    </span>
  ))
  const questions = t.rich(".review_questions_html", { count: weakNumbers.length, numbers })
  return (
    <section id="session_to_review" className="rounded-card border border-line bg-white p-4 text-left">
      {essential ? (
        <p className="text-ink">{t.rich(".to_review_essential_html", { essential: essential.name, questions })}</p>
      ) : (
        <>
          <p className="text-ink">{t.rich(".to_review_lesson_html", { questions })}</p>
          <p className="mt-1">
            <A href={lessonHref(result)} preload={false} className="text-sm font-medium text-brand-strong underline">
              {t(".whole_lesson")}
            </A>
          </p>
        </>
      )}
    </section>
  )
}

/** Refaire dans la feuille d'où vient l'élève, si elle porte encore l'exercice. */
function redoHref({ courseSlug, exercise: { publicId }, owner }: SessionResultModel): string | null {
  if (!owner?.sheet?.isFound) return null
  const fill = owner.returnTo === "sheet" ? `/courses/${courseSlug}/feuilles` : "/students/classroom/devoirs"
  return `${fill}/${owner.sheet.anchor}/remplir?redo=${publicId}#sheet-exercise-${publicId}`
}

/** Le second bouton : le suivant non fait de la feuille, sinon la leçon ou « Ma classe ». */
function backLink(result: SessionResultModel): { href: string; label: string } {
  const { courseSlug, exercise, owner } = result
  const sheet = owner?.sheet ?? null
  const next = sheet?.isFound ? sheet.next : null
  switch (owner?.returnTo) {
    case "sheet":
      if (!sheet) return { href: `/courses/${courseSlug}#sheet-exercise-${exercise.publicId}`, label: t(".back_to_lesson") }
      if (!sheet.isFound) break
      if (!next) return { href: `/courses/${courseSlug}#${sheet.anchor}`, label: t(".back_to_lesson") }
      return { href: `/courses/${courseSlug}/feuilles/${sheet.anchor}/remplir#sheet-exercise-${next}`, label: t(".continue_exercises") }
    case "class":
      if (!sheet?.isFound) return { href: "/students/classroom", label: t(".back_to_class") }
      if (!next) return { href: `/students/classroom#${sheet.anchor}`, label: t(".back_to_class") }
      return { href: `/students/classroom/devoirs/${sheet.anchor}/remplir#sheet-exercise-${next}`, label: t(".back_to_assignment") }
  }
  return { href: lessonHref(result), label: t(".back_to_lesson") }
}

/** L'effet sur la fiche, « Refaire l'exercice » (caché au sans-faute, l'heure de reprise pendant la pause), le retour, l'invitation. */
function Next(result: SessionResultModel) {
  const { exercise, courseSlug, essential, owner, canRestart, isPerfect } = result
  const resumeAt = owner?.resumeAt ?? null
  const redo = redoHref(result)
  const back = backLink(result)
  return (
    <>
      {owner?.gapOutcome && essential && (
        <GapOutcomeCard
          outcome={owner.gapOutcome}
          courseSlug={courseSlug}
          essential={essential}
          redoHref={canRestart ? redo : null}
          proposedExercise={owner.proposedExercise}
        />
      )}
      {resumeAt && !isPerfect && (
        <p id="restart_pause" className="text-center text-ink">
          {t(".restart_pause", { time: l(resumeAt, "hour_minute") })}
        </p>
      )}
      {canRestart &&
        !isPerfect &&
        (redo ? (
          <Button href={redo} id="restart-exercise-link" size="lg" full icon="arrow-path" preload={false}>
            {tExercise(".redo")}
          </Button>
        ) : (
          <ActionForm action={`/exercises/${exercise.publicId}/sessions`} id="restart-exercise-form">
            <Button type="submit" size="lg" full icon="arrow-path">
              {tExercise(".redo")}
            </Button>
          </ActionForm>
        ))}
      <Button href={back.href} variant="secondary" size="lg" full preload={false}>
        {back.label}
      </Button>
      {owner && <PushInvitation invitation={owner.invitation} />}
    </>
  )
}

/** La correction : trois questions à la fois pour l'élève, toutes pour qui lit sa copie. */
function Review({ review, isRevealed, owner }: SessionResultModel) {
  const reveal = useReveal<HTMLOListElement>(review.length, { step: REVIEW_STEP })
  // Une réponse rédigée et le cahier gardent leur corrigé sous la question.
  const explained = review.filter(({ verdict, explanation }) => verdict !== "compare" && explanation?.trim())
  return (
    <section
      id="session_review"
      aria-labelledby="session_review_title"
      className="rounded-card border border-line bg-white p-5 shadow-card sm:p-6 lg:col-start-2"
    >
      <div className="mb-2">
        <h2 id="session_review_title" className="font-display text-xl font-medium">
          {t(".review_title")}
        </h2>
        {!owner && <p className="mt-1 text-sm text-mute">{isRevealed ? t(".review_hint_reveal") : t(".review_hint_student")}</p>}
      </div>
      <ol className="divide-y divide-line" ref={reveal.ref}>
        {review.map((question, index) => (
          <QuestionReview key={question.number} question={question} isRevealed={isRevealed} {...(owner && reveal.item(index))} />
        ))}
      </ol>
      {owner && (
        <div className="mt-2">
          <RevealMore reveal={reveal} />
        </div>
      )}
      {explained.length > 0 && (
        <div id="session_correction" className="mt-4 rounded-ln bg-mist p-4">
          <h3 className="font-display text-lg font-medium">{t(".correction")}</h3>
          {explained.map(({ number, explanation }) => (
            <MathText
              key={number}
              as="p"
              className="mt-2 text-sm whitespace-pre-line text-ink"
              text={t(".correction_line", { letter: String.fromCharCode("a".charCodeAt(0) + number - 1), text: explanation ?? "" })}
            />
          ))}
        </div>
      )}
    </section>
  )
}
