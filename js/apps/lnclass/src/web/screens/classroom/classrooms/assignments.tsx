import type { ClassroomAssignmentRow } from "#contracts/classroom/classrooms.ts"
import classrooms from "#i18n/generated/classroom/classrooms.ts"
import { scope } from "#i18n/index.ts"
import { REVEAL_LIMIT } from "#web/components/reveal.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { classroomAssignmentRow } from "#web/screens/classroom/classroom-screen-helper.ts"

const t = scope(classrooms, "classroom.classrooms.assignments")

/** Une matière : « Devoirs de mathématiques », un sigle (« SVT ») gardant ses majuscules ; plusieurs (ou l'équipe) : « Devoirs ». */
function groupTitle(assignments: readonly ClassroomAssignmentRow[]): string {
  const [material = "", ...others] = new Set(assignments.map(({ materialName }) => materialName))
  if (others.length > 0) return t(".title")
  return t(".title_one", { material: material === material.toUpperCase() ? material : material.toLowerCase() })
}

export function Assignments({ classroomPublicId, assignments }: { classroomPublicId: string; assignments: ClassroomAssignmentRow[] }) {
  if (assignments.length === 0) return null
  return (
    <Group id="assigned_exercises" title={groupTitle(assignments)} total={assignments.length}>
      {assignments.map((assignment, index) => (
        <Row key={assignment.publicId} {...classroomAssignmentRow(assignment, classroomPublicId)} folded={index >= REVEAL_LIMIT} />
      ))}
    </Group>
  )
}
