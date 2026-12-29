import type { HomeNextStep, StudentHomeModel } from "#contracts/classroom/student-homes.ts"
import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { cx } from "#web/lib/cx.ts"
import { Blocked } from "./next-step/blocked.tsx"
import { ExerciseStep } from "./next-step/exercise.tsx"
import { Failed } from "./next-step/failed.tsx"
import { ReviewStep } from "./next-step/review.tsx"

const t = scope(studentHomes, "classroom.student_homes.next_step.failed")

export type NextStepProps = { step: HomeNextStep; activated: boolean; today: string }
type Props = NextStepProps & { access: StudentHomeModel["access"]; overlap: boolean }

/**
 * « Ton prochain exercice » : une seule carte, à cheval sur le bandeau, un seul bouton. L'accès bloqué prend la place de l'exercice.
 */
export function NextStep({ access, overlap, ...props }: Props) {
  const { step } = props
  const state = access.status === "blocked" ? "blocked" : step.state
  const failed = state === "failed"
  return (
    <section
      id="student_next_step"
      aria-labelledby={failed ? undefined : "student_next_step_title"}
      aria-label={failed ? t(".title") : undefined}
      data-state={state}
      className={cx("relative z-10 mx-gutter rounded-card bg-white shadow-lift lg:mx-0", {
        "p-5": !failed,
        "max-lg:-top-wave-card max-lg:-mb-wave-card": overlap,
      })}
    >
      {state === "blocked" ? (
        <Blocked />
      ) : failed ? (
        <Failed />
      ) : step.review && state === "review" ? (
        <ReviewStep review={step.review} />
      ) : (
        <ExerciseStep {...props} />
      )}
    </section>
  )
}
