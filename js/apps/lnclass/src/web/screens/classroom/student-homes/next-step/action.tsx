import type { HomeExercise } from "#contracts/classroom/student-homes.ts"
import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"

const t = scope(studentHomes, "classroom.student_homes.next_step")

/** L'unique bouton de la carte : « Commencer », « Faire cet exercice » ou « Reprendre à la question N ». */
export function Action({ exercise, advised }: { exercise: HomeExercise; advised: boolean }) {
  const { title, startedSessionPublicId } = exercise
  const number = exercise.answeredCount + 1
  if (startedSessionPublicId)
    return (
      <Button
        href={`/sessions/${startedSessionPublicId}`}
        icon="arrow-path"
        aria-label={t(".resume_label", { number, title })}
        className="mt-4 w-full sm:w-auto"
        preload={false}
      >
        {t(".resume", { number })}
      </Button>
    )
  return (
    <ButtonTo
      action={`/exercises/${exercise.publicId}/sessions`}
      form={{ className: "mt-4 block" }}
      className="ui-button ui-button-md ui-button-primary w-full sm:w-auto"
      aria-label={advised ? t(".advised_label", { title }) : t(".start_label", { title })}
    >
      <Icon name="play" size="sm" />
      {advised ? t(".advised") : t(".start")}
    </ButtonTo>
  )
}
