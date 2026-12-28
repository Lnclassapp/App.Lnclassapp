import classroomStudents from "#i18n/generated/classroom/classroom_students.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { SubjectBadge } from "#web/components/badge.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { MedalTag } from "#web/screens/assessment/badges-helper.ts"
import type { StudentFileProps } from "./show.tsx"

const t = scope(classroomStudents, "classroom.classroom_students.self_practice")

/** Les exercices faits sans devoir ; la direction les lit sans lien. */
export function SelfPracticeList({ file, linked }: StudentFileProps & { linked: boolean }) {
  const { selfPractice: rows, selfPracticeTotal: total, selfPracticeDays: days } = file
  return (
    <section id="student_file_self_practice" aria-labelledby="student_file_self_practice_title" className="lg:col-start-2 lg:row-start-3">
      <h2 id="student_file_self_practice_title" className="mb-2 font-display text-xl font-medium">
        {t(".title", { days })}
      </h2>
      {rows.length === 0 ? (
        <EmptyState title={t(".empty", { days })} icon="sparkles" />
      ) : (
        <>
          <p className="mb-3 text-sm text-mute">
            {t(".hint")} {total > rows.length && t(".truncated", { shown: rows.length, total })}
          </p>
          <ul className="divide-y divide-line rounded-card border border-line bg-white shadow-card">
            {rows.map((row) => (
              <li key={row.sessionPublicId} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 space-y-1">
                  <p className="font-medium break-words">{row.exerciseTitle}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-mute">
                    <SubjectBadge name={row.materialName} category={row.materialCategory} size="sm" />
                    <span>{l(row.completedOn, "due_short")}</span>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p>
                    <MedalTag level={row.medal} size="size-4" />
                  </p>
                  {linked && (
                    <A
                      href={`/sessions/${row.sessionPublicId}/result`}
                      className="inline-flex min-h-tap items-center text-xs font-medium text-brand-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
                    >
                      {t(".see_result")}
                    </A>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
