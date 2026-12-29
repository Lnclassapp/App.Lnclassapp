import {
  coursesPath,
  type GroupedLessonsPage,
  type LessonFilters,
  type LessonsPage,
  type StaffLessonRow,
  type StudentLessonRow,
  type TeacherLessonRow,
} from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"
import { asset } from "#web/lib/asset.ts"
import { cx } from "#web/lib/cx.ts"
import { subjectIllustration, subjectShortLabel } from "#web/lib/subjects.ts"
import { StaffCourseCard, StudentCourseRow } from "./course-card.tsx"
import { NextPage } from "./next-page.tsx"
import { TeacherLevels } from "./teacher-levels.tsx"

const t = scope(courses, "catalog.courses.course_group_title")

/** Une page de `catalog/courses/_page`, puis la suivante ; `nested` : lue à la fin de la précédente. */
type PageProps<Page> = { page: Page; filters: LessonFilters; nested?: boolean }

type StudentPageProps = PageProps<GroupedLessonsPage> & {
  /** La matière de la dernière ligne de la page précédente, déjà titrée. */
  after?: string | undefined
}

/** L'élève : un groupe par matière ; la page suivante continue le groupe ouvert sans répéter son titre. */
export function StudentPage({ page: { rows, page, pages, counts }, filters, nested = false, after }: StudentPageProps) {
  const next = page + 1
  const last = rows.at(-1)?.materialSlug
  return (
    <>
      <div id={nested ? `courses_groups_page_${page}` : "courses_groups"} className="space-y-6" data-bleed-keep="">
        {byMaterial(rows).map(([first, ...others], index) => {
          const list = (
            <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-white shadow-card">
              {[first, ...others].map((course) => (
                <StudentCourseRow key={course.slug} course={course} />
              ))}
            </ul>
          )
          const { materialSlug } = first
          if (index === 0 && materialSlug === after) return <div key={materialSlug}>{list}</div>
          return (
            <section
              key={materialSlug}
              id={`courses_group_${materialSlug}`}
              aria-labelledby={`courses_group_${materialSlug}_title`}
              className={cx(nested && index === 0 && "pt-3")}
            >
              <GroupTitle course={first} count={counts[materialSlug] ?? 0} />
              {list}
            </section>
          )
        })}
      </div>
      {page < pages && (
        <NextPage<GroupedLessonsPage>
          frame="courses"
          number={next}
          href={coursesPath({ ...filters, page: next, after_material: last })}
          className="mt-3 block"
        >
          {(following) => <StudentPage page={following} filters={filters} nested after={last} />}
        </NextPage>
      )}
    </>
  )
}

type Group = [first: StudentLessonRow, ...StudentLessonRow[]]

/** Les lignes qui se suivent dans une même matière. */
function byMaterial(rows: readonly StudentLessonRow[]): Group[] {
  const groups: Group[] = []
  for (const row of rows) {
    const open = groups.at(-1)
    if (open?.[0].materialSlug === row.materialSlug) open.push(row)
    else groups.push([row])
  }
  return groups
}

/** `catalog/courses/_course_group_title` : le titre ouvre la vue de la matière ; le nombre compte toute la recherche. */
function GroupTitle({ course: { materialSlug, materialName }, count }: { course: StudentLessonRow; count: number }) {
  const { path, tint } = subjectIllustration(materialSlug)
  const short = subjectShortLabel(materialSlug)
  return (
    <h2 id={`courses_group_${materialSlug}_title`} className="mb-2">
      <A
        href={coursesPath({ material: materialSlug })}
        aria-label={t(".label", { material: materialName, count })}
        title={short ? materialName : undefined}
        className="group flex min-h-tap items-center gap-3 rounded-ln text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <span className={cx("grid size-10 shrink-0 place-items-center rounded-full", tint)}>
          <img src={asset(path)} alt="" className="size-7" aria-hidden="true" loading="lazy" />
        </span>
        <span className="min-w-0 flex-1 truncate font-display text-lg leading-tight font-medium">{short ?? materialName}</span>
        <span className="shrink-0 text-sm text-mute">{t(".count", { count })}</span>
        <Icon name="chevron-right" variant="mini" size="sm" className="text-mute transition group-hover:translate-x-0.5" />
      </A>
    </h2>
  )
}

type TeacherPageProps = PageProps<LessonsPage<TeacherLessonRow>> & { levelScreen: boolean }

export function TeacherPage({ page, filters, levelScreen }: TeacherPageProps) {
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

export function StaffPage({ page: { rows, page, pages }, filters, nested = false }: PageProps<LessonsPage<StaffLessonRow>>) {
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
