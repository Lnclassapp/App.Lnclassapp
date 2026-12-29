import { lazy, Suspense, useEffect } from "react"
import type { PlayQuestion } from "#contracts/assessment/exercise-sessions.ts"
import type { OfflineSheetModel } from "#contracts/assessment/offline-copies.ts"
import { timeFormats } from "#i18n/generated/_dates.ts"
import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import exercises from "#i18n/generated/assessment/exercises.ts"
import offlineMessages from "#i18n/generated/shared/offline.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { MathText, SimpleFormat } from "#web/components/rich-html.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import examSheet from "#web/styles/generated/exam_sheet.css?url"
import { Figure } from "../../catalog/figures/figure.tsx"
import { useOfflineCopy } from "../../offline/use-copy.ts"
import { BLANK_MARKER } from "../blanks-helper.ts"
import { answerName } from "../copy-sheet.ts"
import { KIND_FIELDS } from "../exercise-sessions/kinds/index.tsx"
import { Blocks } from "../statement-blocks/blocks.tsx"

const t = scope(messages, "assessment.exercise_sessions.show")
const kinds = scope(messages, "assessment.exercise_sessions.kinds")
const offline = scope(offlineMessages, "offline.copy")
const exercise = scope(exercises, "assessment.exercises.show")

// Vu après la remise seulement : son code ne pèse pas sur l'ouverture. Sans lui, la copie reste gardée et la page le dit.
const loadResult = () => import("./result.tsx")
const OfflineResult = lazy(() =>
  loadResult().then(
    (screen) => ({ default: screen.OfflineResult }),
    (error: unknown) => {
      console.warn("copie hors ligne : résultat non affiché", error)
      return { default: ResultMissing }
    },
  ),
)

function ResultMissing() {
  return (
    <p id="offline-result-missing" role="status" className="rounded-card bg-warning-soft px-4 py-3 text-sm font-medium text-warning">
      {offline(".result_failed")}
    </p>
  )
}

/** L'heure du téléphone, non celle du serveur : hors ligne, c'est la seule que l'élève voit. */
const clockTime = (at: Date): string =>
  timeFormats.hour_minute.replace("%H", String(at.getHours()).padStart(2, "0")).replace("%M", String(at.getMinutes()).padStart(2, "0"))

/** La copie faite hors ligne : la feuille de la copie en ligne, sans session, sans indice et sans bonne réponse. */
export function OfflineCopyNew(sheet: OfflineSheetModel) {
  const { exercisePublicId, exerciseTitle, questions } = sheet
  const copy = useOfflineCopy(exercisePublicId)
  // Le résultat s'affiche sans réseau : son code arrive pendant que l'élève répond.
  useEffect(() => {
    loadResult().catch((error: unknown) => console.warn("copie hors ligne : résultat non préparé", error))
  }, [])
  return (
    <Shell title={t(".page_title", { title: exerciseTitle })} navKey="courses">
      <link rel="stylesheet" href={examSheet} precedence="default" />
      <div className="exam-sheet">
        <BackLink label={exerciseTitle} href={`/exercises/${exercisePublicId}`} />
        <div id="copy-sheet" className="sheet-cahier mx-auto w-full max-w-180">
          {copy.result ? (
            <Suspense>
              <OfflineResult exercisePublicId={exercisePublicId} {...copy.result} />
            </Suspense>
          ) : (
            // Sans adresse : la feuille se corrige et se range sur le téléphone.
            <form id="copy-form" ref={copy.form} noValidate onSubmit={copy.submit} onInput={copy.count} onChange={copy.count}>
              <header id="exam-header" className="exam-header">
                <span>{t(".exam_kind")}</span>
                <span className="exam-header-brand">{t(".exam_brand")}</span>
              </header>
              <h1 className="exam-title">{exerciseTitle}</h1>
              <p id="exam-instructions" className="exam-instructions mb-4">
                {t(".questions", { count: questions.length })}
              </p>
              <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-paper py-3">
                <p id="copy-counter" className="text-sm font-medium text-ink tabular-nums" aria-live="polite">
                  {t(".counter", { answered: copy.answered, total: questions.filter(({ counted }) => counted).length })}
                </p>
                <a
                  href="#copy-statement"
                  className="inline-flex min-h-tap items-center gap-1.5 text-sm font-medium text-brand-strong underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
                >
                  <Icon name="document-text" variant="mini" size="sm" />
                  {t(".review_statement")}
                </a>
              </div>
              <Statement {...sheet} />

              <p
                id="offline-copy-not-saved"
                ref={copy.notSavedAlert}
                role="alert"
                hidden={!copy.notSaved}
                className="mb-6 rounded-card bg-warning-soft px-4 py-3 text-sm font-medium text-warning"
              >
                {offline(".not_saved")}
              </p>

              {copy.resume !== null ? (
                <p id="exercise_paused" className="text-center text-sm text-mute">
                  {exercise(".paused", { time: clockTime(new Date(copy.resume)) })}
                </p>
              ) : (
                <>
                  <ol className="list-none space-y-6">
                    {questions.map((question) => (
                      <li key={question.number} id={`question-${question.number}`}>
                        <Question {...question} />
                      </li>
                    ))}
                  </ol>
                  <div className="sticky bottom-0 z-10 -mx-gutter mt-6 bg-paper px-gutter pt-4 pb-safe-action min-[700px]:mx-0 min-[700px]:px-0">
                    <p className="mb-3 text-sm text-mute">{offline(".footer")}</p>
                    {!copy.resultFailed && (
                      <Button type="submit" size="lg" full disabled={copy.sending}>
                        {t(".submit")}
                      </Button>
                    )}
                    <p
                      id="offline-copy-result-failed"
                      role="status"
                      hidden={!copy.resultFailed}
                      className="mt-3 rounded-card bg-warning-soft px-4 py-3 text-sm font-medium text-warning"
                    >
                      {offline(".result_failed")}
                    </p>
                  </div>
                </>
              )}
            </form>
          )}
        </div>
      </div>
    </Shell>
  )
}

const Statement = ({ statement, statementBlocks, figure }: OfflineSheetModel) => (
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

/** Une phrase à champs remplace l'énoncé : la légende est alors la consigne. */
function legendOf({ kind, content, blanks }: PlayQuestion): string {
  if (kind === "fill_blank" || (kind === "numeric" && blanks > 1)) return kinds(".fill_blank.legend")
  if (kind === "select" && content.includes(BLANK_MARKER)) return kinds(".select.legend")
  return content
}

function Question(question: PlayQuestion) {
  const { number, image, kind } = question
  const Fields = KIND_FIELDS[kind]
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
      <fieldset className="min-w-0 space-y-4">
        <legend className="mb-2">
          <span className="block text-xs font-medium tracking-wide text-mute uppercase">{t(".question", { number })}</span>
          <MathText
            className="mt-1 block font-display text-xl font-medium text-balance whitespace-pre-line text-ink"
            text={legendOf(question)}
          />
        </legend>
        <Fields question={question} name={answerName(number)} number={number} />
      </fieldset>
    </Card>
  )
}
