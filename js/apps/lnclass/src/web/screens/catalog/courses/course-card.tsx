import type { StaffLessonRow, StudentLessonRow } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge, SubjectBadge } from "#web/components/badge.tsx"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"
import { ContentStatusBadge } from "../content-status-helper.ts"

const t = scope(courses, "catalog.courses.course_card")
const SCHOOL_YEAR = /(\d{4}-\d{4})/

/** « Tle D ». */
export const levelName = (course: { levelName: string; seriesName: string | null }): string =>
  [course.levelName, course.seriesName].filter((name) => name !== null).join(" ")

/** « Leçon 3 », sans « Progression DPFC » : la page l'écrit une fois. */
export const lessonLabel = (subtitle: string | null): string =>
  (subtitle ?? "")
    .split(/[ \t\r\n\f\v]+[·–—-][ \t\r\n\f\v]+/)
    .filter((part) => !/^Progression DPFC/i.test(part))
    .join(" · ")
    .trim()

/** La carte d'une leçon pour l'équipe et la direction ; « Publié », l'état normal, n'est pas écrit. */
export const StaffCourseCard = ({ course }: { course: StaffLessonRow }) => (
  <li id={`course_${course.slug}`}>
    <Card href={`/courses/${course.slug}`} className="group h-full">
      <div className="flex h-full flex-col">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <SubjectBadge name={course.materialName} category={course.materialCategory} />
          <Badge>{levelName(course)}</Badge>
        </div>
        <h2 className="font-display text-lg leading-tight font-medium text-balance text-ink">{course.name}</h2>
        {course.subtitle?.trim() && (
          <p className="mt-2 line-clamp-2 text-sm text-pretty text-mute">
            {/* Une année scolaire (« 2026-2027 ») ne se coupe pas à son tiret. */}
            {course.subtitle.split(SCHOOL_YEAR).map((part, index) =>
              index % 2 === 1 ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: les morceaux d'un texte, dans l'ordre
                <span key={index} className="whitespace-nowrap">
                  {part}
                </span>
              ) : (
                part
              ),
            )}
          </p>
        )}
        <div className="flex-1" />
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-strong">
            {t(".open")}
            <Icon name="arrow-right" variant="mini" size="sm" className="transition group-hover:translate-x-1" />
          </span>
          {course.status !== undefined && course.status !== "published" && <ContentStatusBadge status={course.status} />}
        </div>
      </div>
    </Card>
  </li>
)

/** La ligne d'une leçon de l'élève : la ligne entière est le lien, jamais préchargé (ADR-0113). */
export function StudentCourseRow({ course: { slug, name, subtitle, progress } }: { course: StudentLessonRow }) {
  const lesson = lessonLabel(subtitle)
  return (
    <li id={`course_${slug}`}>
      <A
        href={`/courses/${slug}`}
        preload={false}
        className="group flex min-h-tap items-center gap-3 px-4 py-3 transition hover:bg-mist active:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
      >
        <div className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-ink">{name}</span>
          {(lesson || progress !== "new") && (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-mute">
              {lesson && <span className="min-w-0 text-pretty">{lesson}</span>}
              <Progress progress={progress} />
            </p>
          )}
        </div>
        <Icon name="chevron-right" variant="mini" className="shrink-0 text-mute transition group-hover:translate-x-0.5" />
      </A>
    </li>
  )
}

/** « En cours », ou la coche, lue « Terminée » par les lecteurs d'écran. */
export const Progress = ({ progress }: Pick<StudentLessonRow, "progress">) => (
  <>
    {progress === "started" && (
      <Badge tone="brand" size="sm">
        {t(".progress.started")}
      </Badge>
    )}
    {progress === "done" && (
      <>
        <Icon name="check-circle" variant="solid" size="sm" className="text-success" />
        <span className="sr-only">{t(".progress.done")}</span>
      </>
    )}
  </>
)
