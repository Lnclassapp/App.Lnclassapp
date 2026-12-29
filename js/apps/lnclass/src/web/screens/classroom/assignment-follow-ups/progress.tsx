import type { AssignmentFollowUpModel } from "#contracts/classroom/assignment-follow-ups.ts"
import comprehensionTexts from "#i18n/generated/assessment/comprehension.ts"
import followUps from "#i18n/generated/classroom/assignment_follow_ups.ts"
import { l, scope } from "#i18n/index.ts"
import { Progress as ProgressBar } from "#web/components/progress.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { cx } from "#web/lib/cx.ts"
import { RemindButton } from "#web/screens/assessment/comprehension/remind-button.tsx"
import { medalSummary, nextStepText } from "./reading.ts"

const t = scope(followUps, "classroom.assignment_follow_ups.progress")
const reading = scope(comprehensionTexts, "assessment.comprehension")

/** « Où en est la classe » : trois chiffres d'une seule lecture, la barre, la phrase du prochain geste et la relance. */
export function Progress({ followUp }: { followUp: AssignmentFollowUpModel }) {
  const { classroomPublicId, assignmentPublicId, comprehension, canRemind } = followUp
  const { done, present } = comprehension
  const pending = present - done
  const cells = [
    { key: "done", count: done },
    { key: "pending", count: pending },
    { key: "students", count: present },
  ] as const
  const sentence = sentenceOf(followUp)
  return (
    <section id="follow_up_progress" aria-labelledby="follow_up_progress_title">
      <h2 id="follow_up_progress_title" className="px-4 pb-2 text-sm font-medium text-mute">
        {t(".title")}
      </h2>
      {present === 0 ? (
        <EmptyState title={reading(".empty.title")} description={reading(".empty.description")} icon="chart-pie" />
      ) : (
        <div className="space-y-4 rounded-card bg-white p-4">
          <dl className="grid grid-cols-3 text-center">
            {cells.map(({ key, count }) => (
              <div key={key} className={cx("px-2", key !== "done" && "border-l border-line")}>
                <dd className="text-2xl font-medium text-ink tabular-nums">{count}</dd>
                <dt className="text-sm text-mute">{t(`.${key}`, { count })}</dt>
              </div>
            ))}
          </dl>
          <ProgressBar done={done} total={present} label={t(".bar_label")} />
          {sentence && (
            <p id="comprehension_next_step" className="text-base text-ink">
              <span className="sr-only">{reading(".next_step.label")} · </span>
              {sentence}
            </p>
          )}
          {canRemind && (
            <RemindButton path={`/classrooms/${classroomPublicId}/assignments/${assignmentPublicId}/reminder`} count={pending} />
          )}
        </div>
      )}
    </section>
  )
}

function sentenceOf({ comprehension, dueOn, isOverdue }: AssignmentFollowUpModel): string {
  const { done, present, badgeCounts } = comprehension
  const pending = present - done
  const late = isOverdue && dueOn !== null
  const medals = medalSummary(badgeCounts)
  return [
    pending > 0 && (late ? t(".pending_overdue", { count: pending, date: l(dueOn, "due_short") }) : t(".pending_open", { count: pending })),
    medals && t(".medals", { count: done, medals }),
    nextStepText(comprehension),
  ]
    .filter(Boolean)
    .join(" ")
}
