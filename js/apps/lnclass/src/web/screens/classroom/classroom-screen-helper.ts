import { type ComponentProps, createElement as h } from "react"
import type { ClassroomAssignmentRow, ClassroomStudentRow } from "#contracts/classroom/classrooms.ts"
import comprehension from "#i18n/generated/assessment/comprehension.ts"
import exercises from "#i18n/generated/assessment/exercises.ts"
import classrooms from "#i18n/generated/classroom/classrooms.ts"
import { scope } from "#i18n/index.ts"
import { Avatar } from "#web/components/avatar.tsx"
import { Badge } from "#web/components/badge.tsx"
import type { Row } from "#web/components/screens.tsx"
import { asset } from "#web/lib/asset.ts"
import { dueForTeacher } from "#web/lib/due-date.ts"
import { subjectIllustration } from "#web/lib/subjects.ts"

const t = scope(classrooms, "classroom.classrooms")
const tLate = scope(comprehension, "assessment.comprehension.progress")
const tType = scope(exercises, "assessment.exercises.show.exercise_types")

type RowProps = ComponentProps<typeof Row>

/** Un devoir de la page d'une classe, en retard selon le jour du serveur (`today`). Sans droit de suivi (counts null) : ni lien, ni nombres, ni retard. */
export function classroomAssignmentRow(row: ClassroomAssignmentRow, classroomPublicId: string, today: string): RowProps {
  const { counts, dueOn } = row
  const { path, tint } = subjectIllustration(row.materialSlug)
  const lateCount = counts && dueOn !== null && dueOn < today ? counts.pending : 0
  // La date reste absolue : une capture d'écran reste juste le lendemain.
  const due = dueForTeacher(dueOn)
  const type = `${tType.dynamic(`.${row.exerciseType}`)} · ${due.charAt(0).toLowerCase()}${due.slice(1)}`
  return {
    id: `assignment_${row.publicId}`,
    title: row.exerciseTitle,
    href: counts && `/classrooms/${classroomPublicId}/assignments/${row.publicId}`,
    detail: lateCount > 0 ? [`${type} `, badge("late", tLate(".late", { count: lateCount }), false)] : type,
    icon: h("img", { src: asset(path), alt: "", className: "size-7", loading: "lazy" }),
    tint,
    trailing: counts && progress(counts.done, counts.done + counts.pending),
  }
}

/** Un élève de la page d'une classe : son état seul à droite, rien sans exercice assigné. */
export function classroomStudentRow(row: ClassroomStudentRow, classroomPublicId: string): RowProps {
  const { publicId, displayName, lateCount } = row
  return {
    id: `student_${publicId}`,
    title: displayName,
    href: `/classrooms/${classroomPublicId}/students/${publicId}`,
    icon: h(Avatar, { name: displayName, src: row.photoUrl, size: "md" }),
    tint: "bg-transparent",
    detail: lateCount > 0 && t(".roster.late_detail", { count: lateCount }),
    trailing: studentState(row),
    link: { top: true },
  }
}

function badge(key: string, children: string, dot: boolean) {
  const props = { children, tone: "warning", size: "sm", dot } as const
  return h(Badge, { key, ...props })
}

/** « 10/40 » en gras, « faits » dessous. */
const progress = (done: number, total: number) =>
  h(
    "span",
    { className: "block text-right" },
    h("span", { className: "block text-base font-medium text-ink tabular-nums" }, `${done}/${total}`),
    " ",
    h("span", { className: "block text-xs text-mute" }, t(".assignments.done_caption")),
  )

function studentState({ assignedCount, lateCount }: ClassroomStudentRow) {
  if (assignedCount === 0) return null
  if (lateCount > 0) return badge("late", t(".roster.state_late"), true)
  return h("span", { className: "text-sm text-mute" }, t(".roster.state_up_to_date"))
}
