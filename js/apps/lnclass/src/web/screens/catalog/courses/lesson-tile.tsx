import type { StudentLessonRow, TeacherLessonRow } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"
import { asset } from "#web/lib/asset.ts"
import { cx } from "#web/lib/cx.ts"
import { subjectIllustration } from "#web/lib/subjects.ts"
import { lessonNumber } from "../lesson-subtitle.ts"
import { lessonIconKey, lessonIconShapes, lessonIconTint, lessonShortTitle } from "../lesson-tile-helper.ts"

const t = scope(courses, "catalog.courses.lesson_tile")

/** `catalog/courses/_lesson_tile` : toute la tuile mène à la leçon ; jamais préchargée, l'ouverture retient les lectures (ADR-0113). */
export function LessonTile({ course }: { course: TeacherLessonRow | StudentLessonRow }) {
  const { slug, name, subtitle } = course
  const number = lessonNumber(subtitle)
  const isDone = "progress" in course && course.progress === "done"
  return (
    <li id={`course_${slug}`}>
      <A
        href={`/courses/${slug}`}
        title={name}
        preload={false}
        className="group relative flex min-h-tap flex-col items-center gap-1.5 rounded-ln px-0.5 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <span className="relative">
          <span
            className={cx(
              "grid size-12 place-items-center rounded-ln text-brand-strong transition group-active:scale-95",
              lessonIconTint(course),
            )}
            aria-hidden="true"
          >
            <LessonIcon materialSlug={course.materialSlug} name={name} />
          </span>
          {isDone && (
            <Icon name="check-circle" variant="solid" size="sm" className="absolute -top-1 -right-1 rounded-full bg-white text-success" />
          )}
        </span>
        <span className="line-clamp-2 text-sm leading-tight font-medium break-words text-ink" aria-hidden="true">
          {lessonShortTitle(name)}
        </span>
        <span className="sr-only">{name}</span>
        {number !== null && <span className="-mt-1 text-xs text-mute">{t(".number", { number })}</span>}
        {isDone && <span className="sr-only">{t(".done")}</span>}
      </A>
    </li>
  )
}

/** Le pictogramme calculé du titre, sinon l'image de la matière. */
function LessonIcon({ materialSlug, name }: { materialSlug: string; name: string }) {
  const key = lessonIconKey({ materialSlug, name })
  if (!key) return <img src={asset(subjectIllustration(materialSlug).path)} alt="" className="size-7" />
  return (
    <svg
      viewBox="0 0 28 28"
      className="size-7"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-icon={key}
    >
      {lessonIconShapes(key).map(([Tag, attributes]) => (
        <Tag key={JSON.stringify(attributes)} {...attributes} />
      ))}
    </svg>
  )
}
