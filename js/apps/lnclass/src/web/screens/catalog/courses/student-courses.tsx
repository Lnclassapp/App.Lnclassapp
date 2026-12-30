import { coursesPath, type StudentCoursesModel } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { SearchResults } from "#web/components/search-form.tsx"
import { asset } from "#web/lib/asset.ts"
import { cx } from "#web/lib/cx.ts"
import { subjectIllustration, subjectShortLabel } from "#web/lib/subjects.ts"
import { LessonCards } from "./lesson-cards.tsx"
import { LessonSearch } from "./lesson-search.tsx"
import { StudentPage } from "./page.tsx"
import { NoClassroom, NoLesson, NoMatch, ResultsBar } from "./results.tsx"

const t = scope(courses, "catalog.courses.index")
type StudentCoursesProps = { courses: StudentCoursesModel }

/** Le Cours de l'élève : une liste par matière au téléphone, une matière à la fois et ses leçons en cartes sur ordinateur. */
export const StudentCourses = ({ courses: model }: StudentCoursesProps) => (
  <div id="student_courses" className="mx-auto w-full max-w-180 lg:max-w-240">
    <div className="lg:hidden">
      <PhoneCourses courses={model} />
    </div>
    <div id="student_lessons" className="hidden lg:block">
      <DesktopLessons courses={model} />
    </div>
  </div>
)

const totalOf = (count: number): string => t(".student_total", { total: t(".total", { count }) })

function PhoneCourses({ courses: { filters, title, hasClassroom, lessons } }: StudentCoursesProps) {
  // La matière d'une adresse n'est pas un filtre que l'élève quitte.
  const { material: _, ...left } = filters
  const kept = title ? { material: title.slug } : {}
  const resetHref = Object.keys(left).length > 0 ? coursesPath(kept) : null
  return (
    <>
      {title ? (
        <div id="courses_material_title" className="mb-6 flex items-center gap-3">
          <span className={cx("grid size-12 shrink-0 place-items-center rounded-full", subjectIllustration(title.slug).tint)}>
            <img src={asset(subjectIllustration(title.slug).path)} alt="" className="size-8" aria-hidden="true" />
          </span>
          <h1 className="min-w-0 font-display text-2xl font-medium tracking-tight text-balance sm:text-3xl">{title.name}</h1>
        </div>
      ) : (
        <div className="mb-6 flex flex-wrap items-center gap-x-1">
          <h1 className="font-display text-2xl font-medium tracking-tight text-balance sm:text-3xl">{t(".title")}</h1>
          <InfoTip label={t(".student_scope_label")}>{t(".student_scope")}</InfoTip>
        </div>
      )}
      <LessonSearch
        filters={filters}
        kept={kept}
        label={t(".filters.label")}
        placeholder={t(".filters.search")}
        look="rounded"
        className="mb-6"
      />
      <SearchResults id="courses">
        <ResultsBar
          id="courses_total"
          total={totalOf(lessons.total)}
          totalClassName="text-sm font-medium text-mute"
          resetId="courses_reset"
          resetHref={resetHref}
        />
        {lessons.rows.length > 0 ? (
          <StudentPage page={lessons} filters={filters} />
        ) : (
          <div id="courses_empty">
            {resetHref ? (
              <NoMatch description={t(".student_no_match_description")} resetHref={resetHref} />
            ) : hasClassroom ? (
              <NoLesson />
            ) : (
              <NoClassroom />
            )}
          </div>
        )}
      </SearchResults>
    </>
  )
}

function DesktopLessons({ courses: { filters, materials, cards } }: StudentCoursesProps) {
  const { q } = filters
  const kept = cards ? { material: cards.material } : {}
  const resetHref = q ? coursesPath(kept) : null
  return (
    <>
      <h1 className="mb-4 font-display text-2xl font-medium tracking-tight text-balance">{t(".title")}</h1>
      {cards && (
        <>
          <nav id="lesson_materials" aria-label={t(".lessons.materials_label")} className="mb-4">
            <ul className="flex flex-wrap gap-2">
              {materials.map((material) => (
                <li key={material.slug}>
                  <MaterialPill {...material} active={material.slug === cards.material} />
                </li>
              ))}
            </ul>
          </nav>
          <LessonSearch
            id="lessons-filters"
            fieldId="lesson_q"
            filters={filters}
            kept={kept}
            label={t(".filters.label")}
            placeholder={t(".filters.search")}
            look="card"
            className="mb-4"
          />
        </>
      )}
      <SearchResults id="lessons">
        {cards && cards.rows.length > 0 ? (
          <>
            <ResultsBar
              id="lessons_total"
              total={totalOf(cards.total)}
              totalClassName="text-sm text-mute"
              resetId="lessons_reset"
              resetHref={resetHref}
            />
            <LessonCards page={cards} q={q} />
          </>
        ) : (
          <div id="lessons_empty">
            {!cards ? (
              <NoClassroom />
            ) : resetHref ? (
              <NoMatch description={t(".student_no_match_description")} resetHref={resetHref} />
            ) : (
              <NoLesson />
            )}
          </div>
        )}
      </SearchResults>
    </>
  )
}

/** Une matière de l'élève : son libellé court seul visible, son nom entier lu et en infobulle. */
function MaterialPill({ slug, name, active }: { slug: string; name: string; active: boolean }) {
  const { path, tint } = subjectIllustration(slug)
  const short = subjectShortLabel(slug)
  return (
    <A
      href={coursesPath({ material: slug })}
      id={`lesson_material_${slug}`}
      aria-current={active ? "page" : undefined}
      title={short ? name : undefined}
      className={cx(
        "inline-flex min-h-tap items-center gap-2 rounded-full border py-1 pr-4 pl-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
        active ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-white text-ink transition hover:bg-mist",
      )}
    >
      <span className={cx("grid size-8 shrink-0 place-items-center rounded-full", active ? "bg-white" : tint)}>
        <img src={asset(path)} alt="" className="size-5" aria-hidden="true" />
      </span>
      {short ? (
        <>
          <span aria-hidden="true">{short}</span>
          <span className="sr-only">{name}</span>
        </>
      ) : (
        name
      )}
    </A>
  )
}
