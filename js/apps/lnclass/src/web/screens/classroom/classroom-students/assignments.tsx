import type { StudentFileAssignment } from "#contracts/classroom/classroom-students.ts"
import classroomStudents from "#i18n/generated/classroom/classroom_students.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge, SubjectBadge } from "#web/components/badge.tsx"
import { Icon } from "#web/components/icon.tsx"
import { RevealMore, useReveal } from "#web/components/reveal.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { dueForTeacher } from "#web/lib/due-date.ts"
import { BADGE_PILL, MedalTag } from "#web/screens/assessment/badges-helper.ts"
import { trendIcon, trendLabel } from "#web/screens/assessment/comprehension-helper.ts"

const t = scope(classroomStudents, "classroom.classroom_students.assignments")
const LINK = "underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
const TITLE = "block py-1 font-medium text-ink break-words"

type AssignmentsProps = {
  classroomPublicId: string
  assignments: StudentFileAssignment[]
  /** false : la direction lit sans lien vers les pages de l'enseignant. */
  linked: boolean
}

export function Assignments({ classroomPublicId, assignments, linked }: AssignmentsProps) {
  const reveal = useReveal(assignments.length)
  return (
    <section
      id="student_file_assignments"
      aria-labelledby="student_file_assignments_title"
      className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mb-8"
    >
      <h2 id="student_file_assignments_title" className="mb-4 font-display text-xl font-medium">
        {t(".title")}
      </h2>
      {assignments.length === 0 ? (
        <EmptyState title={t(".empty.title")} description={t(".empty.description")} icon="clipboard-document-list" />
      ) : (
        <>
          <ul ref={reveal.ref} className="divide-y divide-line rounded-card border border-line bg-white shadow-card">
            {assignments.map((assignment, index) => (
              <li key={assignment.publicId} id={`assignment_${assignment.publicId}`} className="px-4 py-3 sm:px-5" {...reveal.item(index)}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    {linked ? (
                      <A href={`/classrooms/${classroomPublicId}/assignments/${assignment.publicId}`} className={`${TITLE} ${LINK}`}>
                        {assignment.exerciseTitle}
                      </A>
                    ) : (
                      <span className={TITLE}>{assignment.exerciseTitle}</span>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-mute">
                      <SubjectBadge name={assignment.materialName} category={assignment.materialCategory} size="sm" />
                      <span className={assignment.status === "overdue" ? "font-medium text-warning" : ""}>
                        {dueForTeacher(assignment.dueOn)}
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <Status assignment={assignment} />
                  </div>
                </div>
                {assignment.sessionsCount !== null && <Sessions assignment={assignment} linked={linked} />}
              </li>
            ))}
          </ul>
          <RevealMore reveal={reveal} />
        </>
      )}
    </section>
  )
}

/** Fait : la médaille gagnée dans la classe (« À refaire » pour une copie vide ou presque vide), jamais la note. */
function Status({ assignment: { status, medal, doneOn } }: { assignment: StudentFileAssignment }) {
  if (status === "overdue")
    return (
      <Badge tone="warning" dot>
        {t(".overdue")}
      </Badge>
    )
  if (status === "pending" || doneOn === null) return <p className="text-sm text-mute">{t(".not_done")}</p>
  const date = l(doneOn, "due_short")
  return (
    <>
      <p className={BADGE_PILL}>
        <MedalTag level={medal} size="size-4" />
      </p>
      <p className="mt-1 text-xs text-mute">{status === "late" ? t(".late_on", { date }) : t(".done_on", { date })}</p>
    </>
  )
}

const Sessions = ({ assignment, linked }: { assignment: StudentFileAssignment; linked: boolean }) => (
  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {assignment.trend && (
        <span className="flex items-center gap-1 text-mute">
          <Icon name={trendIcon(assignment.trend)} variant="mini" size="sm" />
          {trendLabel(assignment.trend)}
        </span>
      )}
    </p>
    <p className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
      <span className="text-mute tabular-nums">{t(".sessions", { count: assignment.sessionsCount ?? 0 })}</span>
      {linked && (
        <A
          href={`/sessions/${assignment.bestSessionPublicId}/result`}
          className={`inline-flex min-h-tap items-center text-xs font-medium text-brand-strong ${LINK}`}
        >
          {t(".best_session")}
        </A>
      )}
    </p>
  </div>
)
