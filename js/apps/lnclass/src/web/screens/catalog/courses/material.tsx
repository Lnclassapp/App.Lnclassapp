import { coursesPath, type StudentMaterialModel } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { InnerHeader } from "#web/components/screens.tsx"
import { SearchResults } from "#web/components/search-form.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { lessonProgression } from "../lesson-tile-helper.ts"
import { LessonSearch } from "./lesson-search.tsx"
import { LessonTiles } from "./lesson-tiles.tsx"
import { NoLesson, NoMatch } from "./results.tsx"

const t = scope(courses, "catalog.courses")

/** `catalog/courses/material` : une matière de l'élève, ses leçons en tuiles. */
export function MaterialLessons({ lessons: { filters, material, lessons } }: { lessons: StudentMaterialModel }) {
  const { q } = filters
  const kept = { material: material.slug }
  const [first] = lessons.rows
  return (
    <Shell title={material.name} navKey="courses" inner>
      <div id="student_material" className="mx-auto w-full max-w-180 space-y-4 pb-6">
        <InnerHeader title={material.name} backHref="/students" />
        <LessonSearch filters={filters} kept={kept} label={t(".index.filters.label")} placeholder={t(".material.search")} look="plain" />
        <SearchResults id="courses">
          {first ? (
            <section id="student_lessons" aria-labelledby="student_lessons_title">
              <h2 id="student_lessons_title" className="px-1 pb-2 text-sm font-semibold text-mute">
                {lessonProgression(first.subtitle) ?? t(".material.lessons")}
              </h2>
              <div className="overflow-hidden rounded-card bg-white">
                <LessonTiles page={lessons} material={material.slug} q={q} />
              </div>
              <p id="courses_total" className="sr-only" aria-live="polite">
                {t(".index.total", { count: lessons.total })}
              </p>
            </section>
          ) : (
            <div id="courses_empty">
              {q ? <NoMatch description={t(".index.student_no_match_description")} resetHref={coursesPath(kept)} /> : <NoLesson />}
            </div>
          )}
        </SearchResults>
      </div>
    </Shell>
  )
}
