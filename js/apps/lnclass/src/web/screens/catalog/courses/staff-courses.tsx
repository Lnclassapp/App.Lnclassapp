import type { LessonFilters, LessonsPage, StaffCoursesModel, StaffLessonRow } from "#contracts/catalog/courses.ts"
import { coursesPath } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { SearchResults } from "#web/components/search-form.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { StaffFilters } from "./lesson-search.tsx"
import { NextPage } from "./next-page.tsx"
import { NoLesson, NoMatch, ResultsBar } from "./results.tsx"
import { StaffCourseCard } from "./staff-course-card.tsx"

const t = scope(courses, "catalog.courses.index")

/** L'équipe crée et importe ; la direction lit. */
export function StaffCourses({ courses: { filters, isTeam, options, lessons } }: { courses: StaffCoursesModel }) {
  const resetHref = Object.keys(filters).length > 0 ? "/courses" : null
  return (
    <Shell title={t(".page_title")} navKey="courses">
      <PageHeader title={t(".title")} subtitle={t(".subtitle")}>
        {isTeam && (
          <>
            <Button href="/teams/imports/new?kind=course_tree" variant="secondary" icon="arrow-up-tray" modal>
              {t(".import")}
            </Button>
            <Button href="/teams/courses/new" icon="plus" modal>
              {t(".new_course")}
            </Button>
          </>
        )}
      </PageHeader>
      <StaffFilters filters={filters} options={options} />
      <SearchResults id="courses">
        <ResultsBar
          id="courses_total"
          total={t(".total", { count: lessons.total })}
          totalClassName="text-sm text-mute"
          resetId="courses_reset"
          resetHref={resetHref}
        />
        {lessons.rows.length > 0 ? (
          <StaffPage page={lessons} filters={filters} />
        ) : (
          <div id="courses_empty">
            {resetHref ? <NoMatch description={t(".no_match_description")} resetHref={resetHref} /> : <NoLesson />}
          </div>
        )}
      </SearchResults>
    </Shell>
  )
}

type StaffPageProps = { page: LessonsPage<StaffLessonRow>; filters: LessonFilters; nested?: boolean }

/** Une page de `catalog/courses/_page`, puis la suivante ; `nested` : lue à la fin de la précédente. */
function StaffPage({ page: { rows, page, pages }, filters, nested = false }: StaffPageProps) {
  const next = page + 1
  return (
    <>
      <ul
        id={nested ? `courses_list_page_${page}` : "courses_list"}
        className={cx("grid gap-5 sm:grid-cols-2 xl:grid-cols-3", nested && "mt-5")}
      >
        {rows.map((course) => (
          <StaffCourseCard key={course.slug} course={course} />
        ))}
      </ul>
      {page < pages && (
        <NextPage<LessonsPage<StaffLessonRow>>
          frame="courses"
          number={next}
          href={coursesPath({ ...filters, page: next })}
          className="mt-5 block"
        >
          {(following) => <StaffPage page={following} filters={filters} nested />}
        </NextPage>
      )}
    </>
  )
}
