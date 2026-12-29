import { type CourseModel, coursesPath } from "#contracts/catalog/courses.ts"
import type { SheetCard } from "#contracts/catalog/sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { Group, InnerHeader, Row } from "#web/components/screens.tsx"
import { useHashRedirect } from "#web/lib/behaviours.ts"
import { REVEAL_LIMIT } from "#web/lib/reveal.ts"
import { lessonNumber } from "../lesson-tile-helper.ts"
import { levelName } from "./course-card.tsx"
import { SheetStyles } from "./sheets/styles.tsx"

const t = scope(courses, "catalog.courses")

/** `catalog/courses/_student_lesson` : « Réviser », « Prépare interros », « Prépare devoirs » ; un groupe sans ligne est absent. */
export function StudentLesson({ lesson: { course, hasRevision, prepare } }: { lesson: Extract<CourseModel, { view: "student" }> }) {
  const lessonHref = `/courses/${course.slug}`
  const revisionHref = `${lessonHref}/fiche`
  useHashRedirect("fiche-de-revision", revisionHref)
  const number = lessonNumber(course.subtitle)
  const subtitle = [number !== null && t(".lesson_tile.number", { number }), course.materialName, levelName(course)]
    .filter(Boolean)
    .join(" · ")
  const { interros, devoirs, bare } = prepare
  const titleOf = (sheet: SheetCard) => (sheet.kind === "lesson_wide" ? t(".show.lesson_wide_title") : (sheet.title ?? ""))
  return (
    <div id="student_lesson" className="mx-auto w-full max-w-180 space-y-6 pb-6">
      <SheetStyles />
      <InnerHeader title={course.name} subtitle={subtitle} backHref={coursesPath({ material: course.materialSlug })} />
      {hasRevision && (
        <Group id="student_lesson_revise" title={t(".student_lesson.revise")} total={1}>
          <Row
            id="student_lesson_revision_link"
            title={t(".student_lesson.revision")}
            href={revisionHref}
            icon={<Icon name="document-text" />}
          />
        </Group>
      )}
      {interros.length > 0 && (
        <Group id="prepare-interros" title={t(".sheets.interros_section")} total={interros.length}>
          {interros.map((sheet, index) => (
            <Row
              key={sheet.domId}
              id={sheet.domId}
              title={t(".student_lesson.interro", { number: sheet.number, title: titleOf(sheet) })}
              href={`${lessonHref}/feuilles/${sheet.domId}`}
              detail={t(".student_lesson.questions", { count: sheet.questions ?? 0 })}
              tint="bg-warning-soft"
              folded={index >= REVEAL_LIMIT}
              icon={<Icon name="clipboard-document-check" />}
            />
          ))}
        </Group>
      )}
      {/* Une notion sans exercice n'a pas de ligne : son ancre reste la cible des liens. */}
      {bare.length > 0 && (
        <div className="sr-only">
          {bare.map(({ essentialSlug, title }) => (
            <span key={essentialSlug} id={`notion-${essentialSlug}`} tabIndex={-1}>
              {title}. {t(".show.notion_without_exercise")}
            </span>
          ))}
        </div>
      )}
      {devoirs.length > 0 && (
        <Group id="prepare-devoirs" title={t(".sheets.devoirs_section")} total={devoirs.length}>
          {devoirs.map((sheet, index) => (
            <Row
              key={sheet.domId}
              id={sheet.domId}
              title={sheet.title}
              href={`${lessonHref}/feuilles/${sheet.domId}`}
              detail={t(".sheets.card_exercises", { count: sheet.total })}
              value={`${sheet.passed ?? 0}/${sheet.total}`}
              tint="bg-tint-lilac"
              folded={index >= REVEAL_LIMIT}
              icon={<Icon name="pencil-square" />}
            />
          ))}
        </Group>
      )}
    </div>
  )
}
