import type { LessonFilters, LessonsPage, TeacherCoursesModel, TeacherLessonRow } from "#contracts/catalog/courses.ts"
import { coursesPath } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { SearchResults } from "#web/components/search-form.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { NextPage } from "./next-page.tsx"
import { NoLesson, NoMatch, ResultsBar } from "./results.tsx"
import { TeacherHeader } from "./teacher-header.tsx"
import { TeacherLevels } from "./teacher-levels.tsx"

const t = scope(courses, "catalog.courses.index")

/** Une matière à la fois, une colonne centrée sur ordinateur. */
export function TeacherCourses({ courses: model }: { courses: TeacherCoursesModel }) {
  const { filters, levelLabel, materials, hasClassroom, lessons } = model
  const title = levelLabel ?? t(".teacher_page_title")
  const active = materials.find(({ slug }) => slug === filters.material)
  const { q, ...kept } = filters
  const resetHref = q ? coursesPath(kept) : null
  const total = t(".total", { count: lessons.total })
  return (
    <Shell title={title} navKey="courses">
      <div id="teacher_courses" className="lg:mx-auto lg:w-full lg:max-w-190">
        <TeacherHeader title={title} courses={model} />
        <SearchResults id="courses">
          <ResultsBar
            id="courses_total"
            total={active ? t(".teacher_total", { total, material: active.shortname.trim() ? active.shortname : active.name }) : total}
            totalClassName="text-sm text-mute sr-only"
            resetId="courses_reset"
            resetHref={resetHref}
          />
          {lessons.rows.length > 0 ? (
            <TeacherPage page={lessons} filters={filters} levelScreen={levelLabel !== null} />
          ) : (
            <div id="courses_empty">
              {resetHref ? (
                <NoMatch description={t(".teacher_no_match_description")} resetHref={resetHref} />
              ) : materials.length === 0 ? (
                <EmptyState title={t(".teacher_no_material_title")} description={t(".teacher_no_material_description")} icon="book-open">
                  <Button href="/profile/materials/edit" variant="secondary" icon="pencil-square" modal>
                    {t(".teacher_no_material_action")}
                  </Button>
                </EmptyState>
              ) : hasClassroom ? (
                <NoLesson />
              ) : (
                <EmptyState title={t(".teacher_no_class_title")} description={t(".teacher_no_class_description")} icon="user-group">
                  <Button href="/teachers/classrooms" variant="secondary" icon="pencil-square">
                    {t(".teacher_no_class_action")}
                  </Button>
                </EmptyState>
              )}
            </div>
          )}
        </SearchResults>
      </div>
    </Shell>
  )
}

type TeacherPageProps = { page: LessonsPage<TeacherLessonRow>; filters: LessonFilters; levelScreen: boolean }

/** Une page de `catalog/courses/_page`, puis la suivante. */
function TeacherPage({ page, filters, levelScreen }: TeacherPageProps) {
  const next = page.page + 1
  return (
    <>
      <TeacherLevels rows={page.rows} levelScreen={levelScreen} />
      {page.page < page.pages && (
        <NextPage<LessonsPage<TeacherLessonRow>>
          frame="courses"
          number={next}
          href={coursesPath({ ...filters, page: next })}
          className="mt-5 block"
        >
          {(following) => <TeacherPage page={following} filters={filters} levelScreen={levelScreen} />}
        </NextPage>
      )}
    </>
  )
}
