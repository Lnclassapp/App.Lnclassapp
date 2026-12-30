import type { StudentLessonRow } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Icon } from "#web/components/icon.tsx"
import { lessonLabel } from "./course-names.ts"

const t = scope(courses, "catalog.courses.course_card")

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
