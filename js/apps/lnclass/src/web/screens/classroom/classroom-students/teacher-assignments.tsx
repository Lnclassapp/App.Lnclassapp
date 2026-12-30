import { useContext } from "react"
import type { StudentFileAssignment } from "#contracts/classroom/classroom-students.ts"
import classroomStudents from "#i18n/generated/classroom/classroom_students.ts"
import { l, scope, toSentence } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge } from "#web/components/badge.tsx"
import { REVEAL_LIMIT } from "#web/components/reveal.tsx"
import { Group, Unfolded } from "#web/components/screens.tsx"
import { dueForTeacher } from "#web/lib/due-date.ts"
import { GradeWithMedal } from "#web/screens/assessment/badges-helper.ts"

const t = scope(classroomStudents, "classroom.classroom_students.teacher_assignments")
type AssignmentProps = { classroomPublicId: string; assignment: StudentFileAssignment; folded: boolean }

/** Les devoirs de l'élève dans la matière de l'enseignant : deux liens par ligne (le devoir, la meilleure session). */
export function TeacherAssignments({
  classroomPublicId,
  assignments,
}: {
  classroomPublicId: string
  assignments: StudentFileAssignment[]
}) {
  const subject = toSentence([...new Set(assignments.map(({ materialName }) => materialName))])
  return (
    <Group id="student_file_assignments" title={t(".title", { subject })} total={assignments.length}>
      {assignments.map((assignment, index) => (
        <Assignment
          key={assignment.publicId}
          classroomPublicId={classroomPublicId}
          assignment={assignment}
          folded={index >= REVEAL_LIMIT}
        />
      ))}
    </Group>
  )
}

function Assignment({ classroomPublicId, assignment, folded }: AssignmentProps) {
  const { publicId, doneOn, bestSessionPublicId, status } = assignment
  const unfolded = useContext(Unfolded)
  const done = doneOn && t(".done_on", { date: l(doneOn, "due_short") })
  return (
    <li
      id={`assignment_${publicId}`}
      hidden={folded && !unfolded}
      className="flex min-h-tap items-center justify-between gap-3 border-b border-line px-4 py-2.5"
    >
      <div className="min-w-0">
        <A
          href={`/classrooms/${classroomPublicId}/assignments/${publicId}`}
          className="block break-words font-medium text-ink hover:underline"
        >
          {assignment.exerciseTitle}
        </A>
        <p className="text-sm text-mute">{[dueForTeacher(assignment.dueOn), done].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="shrink-0 text-right text-sm">
        {bestSessionPublicId ? (
          <A
            href={`/sessions/${bestSessionPublicId}/result`}
            aria-label={t(".best_session")}
            className="flex min-h-tap items-center text-ink hover:underline"
          >
            <GradeWithMedal grade={assignment.gradeOn20} level={assignment.medal} />
          </A>
        ) : status === "overdue" ? (
          <Badge tone="warning" dot>
            {t(".overdue")}
          </Badge>
        ) : (
          <span className="text-mute">{t(".not_done")}</span>
        )}
      </div>
    </li>
  )
}
