import type { CoursesModel, StaffCoursesModel, TeacherCoursesModel } from "#contracts/catalog/courses.ts"
import { coursesPath } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { SearchResults } from "#web/components/search-form.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { StaffFilters } from "./lesson-search.tsx"
import { MaterialLessons } from "./material.tsx"
import { StaffPage, TeacherPage } from "./page.tsx"
import { NoLesson, NoMatch, ResultsBar } from "./results.tsx"
import { StudentCourses } from "./student-courses.tsx"
import { TeacherHeader } from "./teacher-header.tsx"

const t = scope(courses, "catalog.courses.index")

/** `catalog/courses/index` : le catalogue des leçons, pour chaque rôle. */
export function CoursesIndex({ courses: model }: { courses: CoursesModel }) {
  switch (model.view) {
    case "material":
      return <MaterialLessons lessons={model} />
    case "student":
      return (
        <Shell title={model.title?.name ?? t(".page_title")} navKey="courses">
          <StudentCourses courses={model} />
        </Shell>
      )
    case "teacher":
      return <TeacherCourses courses={model} />
    case "staff":
      return <StaffCourses courses={model} />
  }
}

/** Une matière à la fois, une colonne centrée sur ordinateur. */
function TeacherCourses({ courses: model }: { courses: TeacherCoursesModel }) {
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

/** L'équipe crée et importe ; la direction lit. */
function StaffCourses({ courses: { filters, isTeam, options, lessons } }: { courses: StaffCoursesModel }) {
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
