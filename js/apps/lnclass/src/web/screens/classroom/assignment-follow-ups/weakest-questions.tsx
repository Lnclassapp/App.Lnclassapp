import { useContext } from "react"
import type { WeakestQuestion } from "#contracts/classroom/assignment-follow-ups.ts"
import followUps from "#i18n/generated/classroom/assignment_follow_ups.ts"
import { scope } from "#i18n/index.ts"
import { REVEAL_LIMIT } from "#web/components/reveal.tsx"
import { Group, Unfolded } from "#web/components/screens.tsx"
import { SheetText } from "#web/screens/catalog/courses/sheets/sheet-text.tsx"

const t = scope(followUps, "classroom.assignment_follow_ups")

/** « Questions les moins réussies », sur la classe entière : jamais le filtre d'élèves. */
export const WeakestQuestions = ({ questions }: { questions: WeakestQuestion[] }) =>
  questions.length > 0 && (
    <Group id="comprehension_questions" title={t(".weakest.title")} total={questions.length}>
      {questions.map((question, index) => (
        <Question key={question.number} {...question} folded={index >= REVEAL_LIMIT} />
      ))}
    </Group>
  )

function Question({ number, content, correct, answered, folded }: WeakestQuestion & { folded: boolean }) {
  const unfolded = useContext(Unfolded)
  return (
    <li hidden={folded && !unfolded} className="flex min-h-tap items-center gap-3 px-4 py-2.5">
      <span className="grid size-10 shrink-0 place-items-center rounded-ln bg-brand-soft text-brand-strong tabular-nums" aria-hidden="true">
        {number}
      </span>
      <span className="min-w-0 flex-1 text-base leading-snug font-medium text-pretty text-ink">
        <span className="sr-only">{t(".remediation.question_number", { number })} · </span>
        <SheetText text={content} />
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-base font-medium text-ink tabular-nums">{t(".weakest.score", { correct, answered })}</span>
        <span className="block text-xs text-mute">{t(".weakest.score_label")}</span>
      </span>
    </li>
  )
}
