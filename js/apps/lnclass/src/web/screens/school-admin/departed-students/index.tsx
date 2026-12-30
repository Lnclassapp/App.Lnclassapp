import { useEffect, useRef } from "react"
import type { DepartedStudentModel, DepartedStudentsModel } from "#contracts/school-admin/departed-students.ts"
import texts from "#i18n/generated/school_admin/departed_students.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { FIELD_INPUT, FIELD_VALID } from "#web/components/field.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { SearchButton, SearchForm, SearchResults } from "#web/components/search-form.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { badgesTip } from "#web/screens/assessment/badges-helper.ts"
import { MedalCounts } from "../medals-helper.ts"

const t = scope(texts, "school_admin.departed_students.index")
const PATH = "/school-admin/students/departed"

/** « Anciens élèves » : passés par l'établissement, absents de ses classes de l'année, avec leurs résultats obtenus chez lui. */
export function DepartedStudents({ schoolName, search, students, truncated }: DepartedStudentsModel) {
  const input = useRef<HTMLInputElement>(null)
  // La recherche effacée (bouton, retour arrière) se lit aussi dans le champ, jamais sous les doigts de qui écrit.
  useEffect(() => {
    if (input.current && input.current !== document.activeElement) input.current.value = search
  }, [search])
  return (
    <Shell title={t(".page_title")} navKey="home">
      <PageHeader title={t(".title")} subtitle={schoolName} back={{ label: t(".back"), href: "/school-admin/classrooms" }} />
      <Card id="departed_students">
        <SearchForm
          action={PATH}
          id="departed-students-search"
          role="search"
          aria-label={t(".search.label")}
          className="mb-4 flex items-end gap-3"
        >
          <div className="min-w-0 flex-1">
            <label htmlFor="departed_students_q" className="mb-1.5 block text-sm font-medium text-ink">
              {t(".search.label")}
            </label>
            <input
              ref={input}
              type="search"
              name="q"
              id="departed_students_q"
              defaultValue={search}
              autoComplete="off"
              className={cx(FIELD_INPUT, FIELD_VALID)}
            />
          </div>
          <SearchButton variant="secondary">{t(".search.submit")}</SearchButton>
        </SearchForm>
        <SearchResults id="departed_students_list">
          {students.length > 0 ? (
            <>
              <p aria-live="polite" className="mb-3 text-sm text-mute">
                {t(truncated ? ".truncated" : ".count", { count: students.length })}
              </p>
              <StudentsTable students={students} />
            </>
          ) : search !== "" ? (
            <EmptyState title={t(".search.empty")} icon="magnifying-glass">
              <Button href={PATH} variant="secondary">
                {t(".search.clear")}
              </Button>
            </EmptyState>
          ) : (
            <EmptyState title={t(".empty.title")} description={t(".empty.description")} icon="archive-box" />
          )}
        </SearchResults>
      </Card>
    </Shell>
  )
}

const StudentsTable = ({ students }: { students: readonly DepartedStudentModel[] }) => (
  <div className="relative overflow-x-auto">
    <table className="w-full min-w-xl text-left text-sm">
      <caption className="sr-only">{t(".caption")}</caption>
      <thead className="border-b border-line text-xs text-mute">
        <tr>
          <th scope="col" className="px-2 py-3 font-medium">
            {t(".columns.student")}
          </th>
          <th scope="col" className="px-2 py-3 font-medium">
            {t(".columns.classroom")}
          </th>
          <th scope="col" className="px-2 py-3 text-right align-top font-medium">
            {t(".columns.submitted")}
          </th>
          <th scope="col" className="px-2 py-3 text-right align-top font-medium">
            {t(".columns.medals")} <InfoTip label={t(".columns.medals")}>{badgesTip()}</InfoTip>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {students.map((student, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: aucun identifiant d'élève n'est servi, les lignes sont numérotées
          <tr key={index} id={`departed_student_${index}`}>
            <th scope="row" className="px-2 py-3 font-medium text-ink">
              {student.displayName}
            </th>
            <td className="px-2 py-3">
              {student.classroomName}{" "}
              <span className="block text-xs text-mute">
                {t(".classroom_detail", { level: student.levelName, year: student.schoolYear })}
              </span>
            </td>
            <td className="px-2 py-3 text-right tabular-nums">{student.submittedCount}</td>
            <td className="px-2 py-3 text-right">
              <MedalCounts counts={student.medals} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)
