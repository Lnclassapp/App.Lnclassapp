import type { PaperExercise, SheetSuccess, SheetTargets } from "#contracts/catalog/sheets.ts"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { CardAssign } from "#web/screens/classroom/assignments/card-assign.tsx"
import { CardPick } from "#web/screens/classroom/assignments/card-pick.tsx"
import { Toggle } from "#web/screens/classroom/assignments/toggle.tsx"
import { Success } from "./success.tsx"

type TeacherBarProps = {
  exercise: Pick<PaperExercise, "publicId" | "title">
  targets: SheetTargets | null
  canAssign?: boolean
  success?: SheetSuccess | null
  /** Équipe : la classe dont « Assigner » est plein, le premier de la page seulement. */
  primaryClassroom?: string | null
}

/** `catalog/courses/sheets/_teacher_bar` : la pilule « Assigner » de l'enseignant, les bascules de l'équipe, la réussite de la classe. */
export function TeacherBar({ exercise, targets, canAssign = true, success = null, primaryClassroom = null }: TeacherBarProps) {
  const { role } = useShellUser()
  const teacher = role === "teacher"
  const { publicId: exerciseId, title = "" } = exercise
  const classrooms = targets?.classrooms ?? []
  const states = targets?.states[exerciseId] ?? {}
  const assigned = classrooms.some(({ publicId }) => states[publicId])
  const alone = classrooms.length === 1
  const cards = classrooms.filter(({ publicId }) => states[publicId] || alone)
  const pending = classrooms.filter((target) => !cards.includes(target))
  return (
    <>
      {success && !(teacher && assigned) && <Success exerciseId={exerciseId} success={success} />}
      {canAssign &&
        (teacher ? (
          <>
            {cards.map(({ publicId, name, nextSessionOn, needsSessionDays }) => (
              <CardAssign
                key={publicId}
                classroomPublicId={publicId}
                classroomName={name}
                exerciseId={exerciseId}
                title={title}
                assignmentId={states[publicId]?.assignmentPublicId ?? null}
                dueOn={states[publicId]?.dueOn ?? null}
                nextOn={nextSessionOn}
                needsSessionDays={needsSessionDays}
                showClassroom={!alone}
              />
            ))}
            {pending.length > 0 && <CardPick exerciseId={exerciseId} title={title} classrooms={pending} />}
          </>
        ) : (
          classrooms.map(({ publicId, name, needsSessionDays }) => (
            <Toggle
              key={publicId}
              classroomPublicId={publicId}
              assignableType="Exercise"
              assignableKey={exerciseId}
              assignableName={title}
              classroomName={name}
              assignmentPublicId={states[publicId]?.assignmentPublicId ?? null}
              dueOn={states[publicId]?.dueOn ?? null}
              needsSessionDays={needsSessionDays}
              sheet
              primary={primaryClassroom === publicId}
            />
          ))
        ))}
    </>
  )
}
