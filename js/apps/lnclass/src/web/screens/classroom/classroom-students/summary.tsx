import classroomStudents from "#i18n/generated/classroom/classroom_students.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { BadgePill } from "#web/screens/assessment/badges-helper.ts"
import type { StudentFileProps } from "./show.tsx"

const t = scope(classroomStudents, "classroom.classroom_students.summary")
export const LEVELS = ["bronze", "silver", "gold", "diamond"] as const

/** « 9 faits sur 18 », les retards, puis les médailles de la classe ; rien sans devoir assigné. */
export function Summary({ file }: StudentFileProps) {
  if (file.assignedCount === 0) return null
  const overdue = file.assignments.filter(({ status }) => status === "overdue").length
  return (
    <div id="student_file_summary" className="space-y-3 lg:col-start-1 lg:row-start-1 lg:mb-8">
      <p id="student_file_counts" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
        {t(".done_of", { count: file.doneCount, assigned: file.assignedCount })}
        {overdue > 0 && (
          <Badge tone="warning" dot>
            {t(".late", { count: overdue })}
          </Badge>
        )}
      </p>
      <ul aria-label={t(".badges_label")} className="flex flex-wrap items-center gap-2">
        {LEVELS.filter((level) => file.badgeCounts[level] > 0).map((level) => (
          <li key={level}>
            <BadgePill level={level} count={file.badgeCounts[level]} />
          </li>
        ))}
      </ul>
    </div>
  )
}
