import signature from "#i18n/generated/communication/signature.ts"
import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { DueBadge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { dueBadge } from "#web/lib/due-date.ts"
import type { NextStepProps } from "../next-step.tsx"
import { Action } from "./action.tsx"

const t = scope(studentHomes, "classroom.student_homes.next_step")
const tSignature = scope(signature, "communication.signature")

/** Un exercice : en retard, à rendre, conseillé, ou « Tout est fait » ; sans rien à conseiller, une porte vers les cours. */
export function ExerciseStep({ step, activated, today }: NextStepProps) {
  const allDone = step.state === "all_done"
  const exercise = step.exercise ?? step.recommended
  const advised = step.exercise === null
  const { assigner, otherLateCount } = step
  // Un exercice conseillé le dit à la place du devoir ; un auteur anonymisé laisse « devoir de ta classe ».
  const origin = advised
    ? t(".advised_level")
    : assigner
      ? t(".assigned_by", { teacher: `${tSignature.dynamic(`.${assigner.gender}`)} ${assigner.lastName}` })
      : t(".assigned_class")
  return (
    <>
      <p className="text-xs font-medium tracking-wide text-brand-strong uppercase">
        {allDone ? t(".done_overline") : activated ? t(".overline") : t(".first_overline")}
      </p>
      {exercise ? (
        <>
          <h2 id="student_next_step_title" className="mt-1 line-clamp-2 text-xl font-medium break-words text-ink">
            {exercise.title}
          </h2>
          <p className="mt-1 text-sm text-mute">
            {[exercise.materialName, origin, exercise.questionCount > 0 && t(".questions", { count: exercise.questionCount })]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {dueBadge(exercise.dueOn, { on: today }) && (
            <p className="mt-2">
              <DueBadge dueOn={exercise.dueOn} on={today} />
            </p>
          )}
          <Action exercise={exercise} advised={advised} />
          {otherLateCount > 0 && (
            <p className="mt-1">
              <A
                href="/students/classroom"
                preload={false}
                className="inline-flex min-h-tap items-center gap-1 rounded-sm text-sm font-medium text-brand-strong focus-visible:outline-2 focus-visible:outline-brand"
              >
                {t(".others", { count: otherLateCount })}
                <Icon name="chevron-right" variant="mini" size="sm" />
              </A>
            </p>
          )}
        </>
      ) : (
        <>
          <h2 id="student_next_step_title" className="mt-1 line-clamp-2 text-xl font-medium text-ink">
            {t(".choose.title")}
          </h2>
          <Button href="/courses" iconEnd="arrow-right" className="mt-4 w-full sm:w-auto" preload={false}>
            {t(".choose.action")}
          </Button>
        </>
      )}
      {allDone && <p className="mt-3 text-sm text-mute">{t(".done_count", { count: step.doneCount, total: step.totalCount })}</p>}
    </>
  )
}
