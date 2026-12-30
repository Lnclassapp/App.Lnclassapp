import badges from "#i18n/generated/assessment/badges.ts"
import classroomStudents from "#i18n/generated/classroom/classroom_students.ts"
import { l, scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { REVEAL_LIMIT } from "#web/components/reveal.tsx"
import { Group, InnerHeader, Row } from "#web/components/screens.tsx"
import { GradeWithMedal } from "#web/screens/assessment/badges-helper.ts"
import { Manage } from "./manage.tsx"
import type { StudentFileProps } from "./show.tsx"
import { LEVELS } from "./summary.tsx"
import { TeacherAssignments } from "./teacher-assignments.tsx"

const t = scope(classroomStudents, "classroom.classroom_students.teacher_file")
const levelName = scope(badges, "assessment.badges.levels")

/** La fiche de l'enseignant : fond gris et cartes blanches ; une section vide ne se montre pas. */
export function TeacherFile({ file }: StudentFileProps) {
  const { classroom, student, badgeCounts, assignments, selfPractice } = file
  const arrival = t(".arrived", { date: l(student.joinedOn, "arrived") })
  const overdue = assignments.filter(({ status }) => status === "overdue").length
  const medals = LEVELS.filter((level) => badgeCounts[level] > 0)
  return (
    <>
      <div className="fixed inset-0 -z-10 bg-mist" aria-hidden="true" />
      <div className="mx-auto max-w-3xl space-y-6 pb-10">
        <div id="student_file_identity">
          <InnerHeader
            title={student.displayName}
            subtitle={student.contact ? t(".contact_and_arrival", { number: student.contact, arrival }) : arrival}
            backHref={`/classrooms/${classroom.publicId}`}
          />
        </div>
        {file.assignedCount > 0 && (
          <div id="student_file_summary" className="flex flex-wrap items-center justify-between gap-2 rounded-card bg-white px-4 py-3">
            <div>
              <p id="student_file_counts" className="font-medium">
                {t(".done_of", { count: file.doneCount, assigned: file.assignedCount })}
              </p>
              {medals.length > 0 && (
                <p className="text-sm text-mute">
                  {medals.map((level) => t(".medal", { count: badgeCounts[level], level: levelName(`.${level}`) })).join(" · ")}
                </p>
              )}
            </div>
            {overdue > 0 && (
              <Badge tone="warning" dot>
                {t(".overdue", { count: overdue })}
              </Badge>
            )}
          </div>
        )}
        {assignments.length > 0 && <TeacherAssignments classroomPublicId={classroom.publicId} assignments={assignments} />}
        {selfPractice.length > 0 && (
          <Group id="student_file_self_practice" title={t(".self_practice")} total={selfPractice.length}>
            {selfPractice.map((row, index) => (
              <Row
                key={row.sessionPublicId}
                title={row.exerciseTitle}
                href={`/sessions/${row.sessionPublicId}/result`}
                detail={l(row.completedOn, "due_short")}
                trailing={<GradeWithMedal grade={row.gradeOn20} level={row.medal} />}
                folded={index >= REVEAL_LIMIT}
              />
            ))}
          </Group>
        )}
        <Manage file={file} wave />
      </div>
    </>
  )
}
