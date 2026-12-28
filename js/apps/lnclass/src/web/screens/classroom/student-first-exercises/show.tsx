import type { FirstExerciseModel } from "#contracts/classroom/student-first-exercises.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import firstExercises from "#i18n/generated/classroom/student_first_exercises.ts"
import { scope } from "#i18n/index.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"

const t = scope(courses, "catalog.courses.next_exercise")
const tLater = scope(firstExercises, "classroom.student_first_exercises.show")
const START_ID = "student_first_exercise_start"

/** La fenêtre ouverte d'un exercice à commencer ou à reprendre, ou rien. « Commencer » quitte le cadre. */
export function FirstExerciseWindow({ model: { exercise } }: { model: FirstExerciseModel }) {
  if (!exercise) return null
  const { title, sessionPublicId, resumeNumber: number } = exercise
  const resume = exercise.kind === "resume"
  const label = resume ? t(".resume", { number }) : t(".start")
  const aria = resume ? t(".resume_aria", { title, number }) : t(".start_aria", { title })
  return (
    <Modal
      title={t(".first")}
      id="student_first_exercise_modal"
      open
      size="sm"
      placement="center"
      footer={
        <>
          <ModalClose id="student_first_exercise_later" className="min-h-tap">
            {tLater(".later")}
          </ModalClose>
          {sessionPublicId ? (
            <Button
              href={`/sessions/${sessionPublicId}`}
              icon="arrow-path"
              id={START_ID}
              className="min-h-tap"
              aria-label={aria}
              top
              data-autofocus-fallback=""
            >
              {label}
            </Button>
          ) : (
            <ButtonTo
              action={`/exercises/${exercise.exercisePublicId}/sessions`}
              top
              form={{ className: "contents" }}
              id={START_ID}
              className="ui-button ui-button-md ui-button-primary min-h-tap"
              aria-label={aria}
              data-autofocus-fallback=""
            >
              <Icon name="play" size="sm" />
              {label}
            </ButtonTo>
          )}
        </>
      }
    >
      <h3 className="line-clamp-2 font-display text-base font-medium text-ink">{title}</h3>
      <p className="mt-1 text-sm text-mute">
        {[exercise.materialName, exercise.assigned ? t(".assigned") : exercise.lessonName].join(" · ")}
      </p>
    </Modal>
  )
}
