import type { ExerciseModel } from "#contracts/assessment/exercises.ts"
import messages from "#i18n/generated/assessment/exercises.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { Toggle } from "../../classroom/assignments/toggle.tsx"

const t = scope(messages, "assessment.exercises.show")
type AssignProps = Pick<ExerciseModel, "publicId" | "title"> & { targets: NonNullable<ExerciseModel["targets"]> }

/** UDR-0077 §3.3 : la ligne compacte de la fiche, une par classe. */
export const Assign = ({ publicId, title, targets }: AssignProps) => (
  <Card title={t(".assign_title")} icon="user-group" id="exercise_assign">
    {targets.classrooms.length > 0 ? (
      <ul className="-mx-1 divide-y divide-line rounded-ln border border-line" aria-label={t(".assign_targets", { title })}>
        {targets.classrooms.map((classroom) => (
          <li key={classroom.publicId}>
            <Toggle
              classroomPublicId={classroom.publicId}
              assignableType="Exercise"
              assignableKey={publicId}
              assignableName={title}
              classroomName={classroom.name}
              assignmentPublicId={classroom.assignmentPublicId}
              dueOn={classroom.dueOn}
              needsSessionDays={classroom.needsSessionDays}
              compact
            />
          </li>
        ))}
      </ul>
    ) : (
      <p id="exercise_assign_none" className="text-sm text-mute">
        {t(".assign_none", { level: targets.level })}
      </p>
    )}
  </Card>
)
