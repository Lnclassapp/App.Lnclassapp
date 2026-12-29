import { coursesPath, type TeacherCoursesModel } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { InnerHeader } from "#web/components/screens.tsx"
import { cx } from "#web/lib/cx.ts"
import { LessonSearch } from "./lesson-search.tsx"

const t = scope(courses, "catalog.courses.teacher_header")

/** `catalog/courses/_teacher_header` : retour, titre, recherche, et les matières de l'enseignant quand il en a plusieurs. */
export function TeacherHeader({
  title,
  courses: { filters, levelLabel, materials, lessons },
}: {
  title: string
  courses: TeacherCoursesModel
}) {
  const { q: _, ...kept } = filters
  const active = materials.find(({ slug }) => slug === filters.material)
  const subtitle = levelLabel === null ? active?.name : t(".level_subtitle", { material: active?.name ?? "", count: lessons.total })
  return (
    <>
      <InnerHeader title={title} subtitle={subtitle} backHref="/teachers" />
      <div className="mt-2 space-y-4">
        <LessonSearch filters={filters} kept={kept} label={t(".search_label")} placeholder={t(".search")} look="plain" />
        {materials.length > 1 && (
          <nav
            id="courses_material_chips"
            aria-label={t(".chips_label")}
            className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 mask-r-from-90%"
          >
            {materials.map(({ slug, name, shortname }) => (
              <A
                key={slug}
                href={coursesPath({ ...kept, material: slug })}
                aria-current={slug === active?.slug || undefined}
                className={cx(
                  "inline-flex min-h-tap shrink-0 items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-brand",
                  slug === active?.slug ? "border-brand bg-brand text-on-brand" : "border-line bg-white text-ink",
                )}
              >
                {shortname.trim() ? shortname : name}
              </A>
            ))}
          </nav>
        )}
      </div>
    </>
  )
}
