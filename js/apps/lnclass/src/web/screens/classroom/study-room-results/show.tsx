import { useState } from "react"
import type { StudyRoomRank, StudyRoomResultCopy, StudyRoomResultsModel } from "#contracts/classroom/study-room-results.ts"
import texts from "#i18n/generated/study_room_results.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { flashOf } from "#web/lib/api.ts"
import { cx } from "#web/lib/cx.ts"
import { REVEAL_LIMIT, useReveal } from "#web/lib/reveal.ts"
import { STUDY_ROOM_FIELD, studyRoomQuestionNumber } from "../study-room-copies/question.tsx"
import { studyRoomNumber, studyRoomSessionPath } from "../study-room-helper.ts"
import { useInShell } from "../study-room-invitations/unavailable.tsx"
import { StudyRoomScreen } from "../study-rooms/screen.tsx"
import { More } from "./more.tsx"
import { ResultQuestion } from "./question.tsx"

const t = scope(texts, "classroom.study_room_results.show")
const SECTION_TITLE = "px-4 pb-2 text-sm font-medium text-mute"

/** Après la séance : la note, l'état du corrigé, le classement, les questions repliées, puis les formulaires du correcteur. */
export function StudyRoomResults({ results }: { results: StudyRoomResultsModel }) {
  const { room, key, ranking, copies, canReadCopies, canPublish, canGrade } = results
  const shell = useInShell() && room.kind !== "invite"
  const path = studyRoomSessionPath(room, results.publicId)
  const own = copies.find((copy) => copy.own)
  // Le message d'un envoi se lit aussi dans la page, sous l'état du corrigé.
  const [message, setMessage] = useState("")
  const sent = (reply: unknown) => setMessage(flashOf(reply)?.message ?? "")
  return (
    <StudyRoomScreen title={t(".title")} pageTitle={results.title} subtitle={results.title} backHref={path} shell={shell}>
      {own && (own.mark !== null || own.comment?.trim()) && (
        <section
          id="study_room_own_grade"
          aria-labelledby="study_room_own_grade_title"
          className="space-y-1 rounded-card bg-brand-soft p-4 text-brand-strong"
        >
          <h2 id="study_room_own_grade_title" className="text-sm">
            {t(".own_grade")}
          </h2>
          {own.mark !== null && <p className="text-2xl font-medium tabular-nums">{t(".mark", { mark: studyRoomNumber(own.mark) })}</p>}
          {own.comment?.trim() && <p className="text-base break-words whitespace-pre-wrap">{own.comment}</p>}
        </section>
      )}
      <section id="study_room_results" aria-labelledby="study_room_key_status" className="space-y-2 rounded-card bg-white p-4">
        <p role="status" aria-live="polite" className="text-sm text-ink empty:hidden">
          {message}
        </p>
        <h2 id="study_room_key_status" className="text-base font-medium text-ink">
          {t(`.key_status.${key.kind}`)}
        </h2>
        <p className="text-sm text-mute">{t(`.key_hint.${key.kind}`)}</p>
        {!canReadCopies && <p className="text-sm text-mute">{t(".copies_hidden")}</p>}
      </section>
      {ranking.length > 0 && <Ranking ranking={ranking} />}
      <Questions results={results} own={own} />
      {canPublish && <PublishKey results={results} action={`${path}/corrige`} onSent={sent} />}
      {canGrade && copies.length > 0 && (
        <section aria-labelledby="study_room_grades_title" className="space-y-3">
          <h2 id="study_room_grades_title" className="px-4 text-sm font-medium text-mute">
            {t(".grades_title")}
          </h2>
          {copies.map((copy) => (
            <GradeForm
              key={copy.studentPublicId}
              copy={copy}
              results={results}
              action={`${path}/notes/${copy.studentPublicId}`}
              onSent={sent}
            />
          ))}
        </section>
      )}
    </StudyRoomScreen>
  )
}

/** Trois lignes, puis « Voir plus (n) » ; la ligne du lecteur reste toujours visible. */
function Ranking({ ranking }: { ranking: readonly StudyRoomRank[] }) {
  const isFolded = ({ own }: StudyRoomRank, index: number) => index >= REVEAL_LIMIT && !own
  const folded = ranking.filter(isFolded).length
  const reveal = useReveal<HTMLOListElement>(REVEAL_LIMIT + folded)
  return (
    <section id="study_room_ranking" aria-labelledby="study_room_ranking_title">
      <h2 id="study_room_ranking_title" className={SECTION_TITLE}>
        {t(".ranking_title")}
      </h2>
      <div className="overflow-hidden rounded-card bg-white py-1">
        <ol ref={reveal.ref}>
          {ranking.map((entry, index) => {
            const { rank, name, mark, own } = entry
            return (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: deux lignes peuvent porter le même nom
                key={index}
                hidden={isFolded(entry, index) && reveal.left > 0}
                className={cx("flex min-h-tap items-center gap-3 px-4 py-2", own && "mx-2 rounded-ln bg-brand-soft text-brand-strong")}
              >
                <span className="w-6 shrink-0 text-center text-sm font-medium tabular-nums text-mute">{rank ?? t(".no_rank")}</span>
                <span className={cx("min-w-0 flex-1 text-base font-medium break-words", !own && "text-ink")}>{own ? t(".you") : name}</span>
                <span className={cx("shrink-0 text-base tabular-nums", mark === null ? "text-mute" : "font-medium")}>
                  {mark === null ? t(".not_marked") : t(".mark", { mark: studyRoomNumber(mark) })}
                </span>
              </li>
            )
          })}
        </ol>
        <More folded={folded} reveal={reveal} />
      </div>
    </section>
  )
}

function Questions({ results, own }: { results: StudyRoomResultsModel; own: StudyRoomResultCopy | undefined }) {
  const { questions } = results
  const reveal = useReveal(questions.length)
  return (
    <section id="study_room_questions" aria-labelledby="study_room_questions_title">
      <h2 id="study_room_questions_title" className={SECTION_TITLE}>
        {t(".questions_title")}
      </h2>
      <div className="overflow-hidden rounded-card bg-white py-1">
        <ul ref={reveal.ref} className="divide-y divide-line">
          {questions.map((question, index) => (
            <ResultQuestion key={question.key} question={question} results={results} own={own} {...reveal.item(index)} />
          ))}
        </ul>
        <More folded={questions.length - REVEAL_LIMIT} reveal={reveal} />
      </div>
    </section>
  )
}

type FormProps = { results: StudyRoomResultsModel; action: string; onSent: (reply: unknown) => void }

const PublishKey = ({ results, action, onSent }: FormProps) => (
  <ActionForm id="study_room_publish_key" action={action} method="patch" onSuccess={onSent} className="space-y-4 rounded-card bg-white p-4">
    <h2 className="text-base font-medium text-ink">{t(".publish_title")}</h2>
    <p className="text-sm text-mute">{t(".publish_hint")}</p>
    {results.questions.map(({ key }) => (
      <div key={key} className="space-y-1">
        <label htmlFor={`entries_${key}`} className="text-sm text-mute">
          {studyRoomQuestionNumber(key)}
        </label>
        <textarea name={`entries[${key}]`} id={`entries_${key}`} rows={3} maxLength={2000} className={STUDY_ROOM_FIELD} />
      </div>
    ))}
    <Button type="submit" full>
      {t(".publish")}
    </Button>
  </ActionForm>
)

const MARKS = [
  ["correct", ".mark_correct"],
  ["wrong", ".mark_wrong"],
  ["", ".mark_none"],
] as const

/** Juste ou faux par question sur un sujet libre ; un sujet corrigé seul ne reçoit qu'une appréciation. */
function GradeForm({ copy, results, action, onSent }: FormProps & { copy: StudyRoomResultCopy }) {
  const { studentPublicId: id, name, mark, comment } = copy
  const total = mark === null ? t(".not_marked") : t(".grade_mark", { mark: studyRoomNumber(mark) })
  return (
    <ActionForm
      id={`study_room_grade_${id}`}
      action={action}
      method="patch"
      onSuccess={onSent}
      className="space-y-3 rounded-card bg-white p-4"
    >
      <p className="text-base font-medium text-ink">{name}</p>
      {results.key.kind === "automatic" ? (
        <p className="text-sm text-mute">{total}</p>
      ) : (
        <>
          {results.questions.map(({ key }) => (
            <fieldset key={key} className="space-y-1">
              <legend className="text-sm text-mute">
                {t(".question_mark_label", { number: key.replaceAll("q", ""), total: studyRoomNumber(results.scale[key] ?? 0) })}
              </legend>
              <div className="flex gap-2">
                {MARKS.map(([value, label]) => (
                  <label key={label} className="flex-1 cursor-pointer">
                    <input
                      type="radio"
                      name={`marks[${key}]`}
                      value={value}
                      defaultChecked={(copy.verdicts[key] ?? "") === value}
                      id={`marks_${id}_${key}_${value || "none"}`}
                      className="peer sr-only"
                    />
                    <span className="flex min-h-tap items-center justify-center rounded-ln bg-line px-2 text-center text-base text-ink peer-checked:bg-brand peer-checked:text-on-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-2">
                      {t(label)}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <p className="text-sm font-medium text-ink">{total}</p>
        </>
      )}
      <div className="space-y-1">
        <label htmlFor={`comment_${id}`} className="text-sm text-mute">
          {t(".comment_label")}
        </label>
        <textarea name="comment" id={`comment_${id}`} defaultValue={comment ?? ""} rows={2} maxLength={1000} className={STUDY_ROOM_FIELD} />
      </div>
      <Button type="submit" variant="secondary" full>
        {t(".save_grade")}
      </Button>
    </ActionForm>
  )
}
