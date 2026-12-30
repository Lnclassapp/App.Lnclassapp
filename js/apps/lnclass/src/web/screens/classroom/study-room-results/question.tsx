import type { StudyRoomQuestion } from "#contracts/classroom/study-room-copies.ts"
import type { StudyRoomResultCopy, StudyRoomResultsModel, StudyRoomVerdict } from "#contracts/classroom/study-room-results.ts"
import composition from "#i18n/generated/study_room_composition.ts"
import texts from "#i18n/generated/study_room_results.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { MathText } from "#web/components/rich-html.tsx"
import { cx } from "#web/lib/cx.ts"
import { REVEAL_LIMIT, useReveal } from "#web/lib/reveal.ts"
import { QuestionStatement, studyRoomQuestionNumber } from "../study-room-copies/question.tsx"
import { studyRoomAnswerText, studyRoomNumber } from "../study-room-helper.ts"
import { More } from "./more.tsx"

const t = scope(texts, "classroom.study_room_results.show")
const ended = scope(composition, "study_rooms.terminee")
const VERDICTS: Record<StudyRoomVerdict, string> = {
  correct: "bg-success-soft text-ink",
  wrong: "bg-error-soft text-ink",
  blank: "bg-line text-mute",
}

type Props = {
  question: StudyRoomQuestion
  results: Pick<StudyRoomResultsModel, "scale" | "key" | "copies" | "canReadCopies">
  own: StudyRoomResultCopy | undefined
  hidden: boolean
}

/** Une question repliée ; ouverte : ta réponse et son verdict, le corrigé, puis les réponses des autres. */
export function ResultQuestion({ question, results, own, hidden }: Props) {
  const { key, prompt } = question
  const { scale, copies, canReadCopies } = results
  const entry = results.key.entries[key]
  const verdict = own?.verdicts[key]
  const [earned, total] = [own?.points[key], scale[key]]
  const isScored = earned !== undefined && total !== undefined
  const value = isScored ? `${studyRoomNumber(earned)}/${studyRoomNumber(total)}` : verdict && t(`.verdict.${verdict}`)
  const others = canReadCopies ? copies.filter((copy) => !copy.own) : []
  return (
    <li hidden={hidden}>
      <details id={`study_room_result_${key}`} className="group">
        <summary className="flex min-h-tap cursor-pointer list-none items-center gap-3 px-4 py-2.5 hover:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="block text-base font-medium text-ink">{studyRoomQuestionNumber(key)}</span>
            <MathText
              id={`study_room_result_${key}_prompt`}
              className="line-clamp-2 text-sm break-words text-mute group-open:hidden"
              text={prompt}
            />
          </span>
          {value && <span className="shrink-0 text-right text-base font-medium tabular-nums text-ink">{value}</span>}
          <span className="shrink-0 text-mute transition group-open:rotate-180" aria-hidden="true">
            <Icon name="chevron-down" />
          </span>
        </summary>
        <div className="space-y-3 px-4 pt-1 pb-4">
          <QuestionStatement exercise={question.exercise} statement={question.statement} />
          <MathText as="p" className="text-base font-medium break-words whitespace-pre-wrap text-ink" text={prompt} />
          {own && (
            <div id={`study_room_own_${key}`} className="space-y-1">
              <p className="flex flex-wrap items-center gap-2 text-sm text-mute">
                <span>{t(".your_answer")}</span>
                {verdict && <Verdict id={`study_room_verdict_${key}`} verdict={verdict} />}
              </p>
              <AnswerText question={question} copy={own} />
              {isScored && (
                <p className="text-sm font-medium tabular-nums text-brand-strong">
                  {t(".points_score", { earned: studyRoomNumber(earned), total: studyRoomNumber(total) })}
                </p>
              )}
            </div>
          )}
          {entry && (
            <div id={`study_room_key_${key}`} className="space-y-1 rounded-ln bg-success-soft p-3 text-ink">
              <p className="text-sm font-medium">{t(".key_label")}</p>
              {entry.text?.trim() && <MathText as="p" className="text-base break-words whitespace-pre-wrap" text={entry.text} />}
              {entry.explanation?.trim() && (
                <MathText as="p" className="text-sm break-words whitespace-pre-wrap" text={entry.explanation} />
              )}
            </div>
          )}
          {others.length > 0 && <Others question={question} copies={others} />}
        </div>
      </details>
    </li>
  )
}

function Others({ question, copies }: { question: StudyRoomQuestion; copies: readonly StudyRoomResultCopy[] }) {
  const reveal = useReveal(copies.length)
  return (
    <div>
      <p className="text-sm text-mute">{t(".others", { count: copies.length })}</p>
      <ul ref={reveal.ref} className="divide-y divide-line">
        {copies.map((copy, index) => {
          const verdict = copy.verdicts[question.key]
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: deux copies peuvent porter le même nom, et l'ordre ne change pas
            <li key={index} {...reveal.item(index)} className="space-y-1 py-3">
              <p className="flex flex-wrap items-center gap-2 text-sm text-mute">
                <span>{copy.name}</span>
                {verdict && <Verdict verdict={verdict} />}
              </p>
              <AnswerText question={question} copy={copy} />
            </li>
          )
        })}
      </ul>
      <More folded={copies.length - REVEAL_LIMIT} reveal={reveal} />
    </div>
  )
}

const Verdict = ({ id, verdict }: { id?: string; verdict: StudyRoomVerdict }) => (
  <span id={id} className={cx("rounded-ln px-2 py-1 text-sm", VERDICTS[verdict])}>
    {t(`.verdict.${verdict}`)}
  </span>
)

function AnswerText({ question, copy }: { question: StudyRoomQuestion; copy: StudyRoomResultCopy }) {
  const text = studyRoomAnswerText(question, copy.answers[question.key])
  return (
    <MathText
      as="p"
      className={cx("text-base break-words whitespace-pre-wrap", text ? "text-ink" : "text-mute")}
      text={text ?? ended(".unanswered")}
    />
  )
}
