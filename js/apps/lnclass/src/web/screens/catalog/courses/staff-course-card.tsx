import type { StaffLessonRow } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { Badge, SubjectBadge } from "#web/components/badge.tsx"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"
import { ContentStatusBadge } from "../content-status-helper.ts"
import { levelName } from "./course-names.ts"

const t = scope(courses, "catalog.courses.course_card")
const SCHOOL_YEAR = /(\d{4}-\d{4})/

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
