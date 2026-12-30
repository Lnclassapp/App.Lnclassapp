import type { FoundStudentModel, StudentSearchModel } from "#contracts/school-admin/student-searches.ts"
import texts from "#i18n/generated/school_admin/student_searches.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { STUDENT_SEARCH_PATH, StudentSearchForm } from "./form.tsx"

const t = scope(texts, "school_admin.student_searches.show")

/** « Chercher un élève » : 20 élèves au plus, chacun vers sa classe filtrée sur son nom. */
export const StudentSearch = (model: StudentSearchModel) => (
  <Shell title={t(".page_title")} navKey="home">
    <PageHeader title={t(".title")} back={{ label: t(".back"), href: "/school-admin/classrooms" }} />
    <Card id="student_search">
      <StudentSearchForm value={model.search} id="student_search_page" />
      <div id="student_search_results" className="mt-5 border-t border-line pt-4">
        <Results {...model} />
      </div>
    </Card>
  </Shell>
)

function Results({ search, searchable, students, truncated }: StudentSearchModel) {
  if (search === "") return null
  if (!searchable)
    return (
      <p id="student_search_too_short" className="text-sm text-mute">
        {t(".too_short")}
      </p>
    )
  if (students.length === 0)
    return (
      <EmptyState title={t(".empty")} icon="magnifying-glass">
        <Button href={STUDENT_SEARCH_PATH} variant="secondary">
          {t(".clear")}
        </Button>
      </EmptyState>
    )
  return (
    <>
      <p aria-live="polite" className="mb-2 text-sm text-mute">
        {t(".count", { count: students.length })}
      </p>
      <ul id="student_search_list" className="divide-y divide-line">
        {students.map((student, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: aucun identifiant d'élève n'est servi, les lignes sont numérotées
          <li key={index} id={`student_result_${index}`}>
            <Result {...student} />
          </li>
        ))}
      </ul>
      {truncated && (
        <p id="student_search_truncated" className="mt-3 text-sm text-mute">
          {t(".truncated", { count: students.length })}
        </p>
      )}
    </>
  )
}

const Result = ({ displayName, classroomPublicId, classroomName, levelName }: FoundStudentModel) => (
  <A
    href={`/school-admin/classrooms/${classroomPublicId}?${new URLSearchParams({ q: displayName })}`}
    aria-label={t(".result_label", { name: displayName, classroom: classroomName })}
    className="flex min-h-tap items-center justify-between gap-3 py-3 focus-visible:outline-2 focus-visible:outline-brand"
  >
    <span className="min-w-0">
      <span className="block truncate font-medium text-ink">{displayName}</span>
      <span className="block text-sm text-mute">{t(".classroom", { classroom: classroomName, level: levelName })}</span>
    </span>
    <Icon name="chevron-right" variant="mini" size="sm" className="text-mute" />
  </A>
)
