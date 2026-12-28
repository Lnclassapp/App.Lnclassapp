import type { SheetCard, TeacherLessonModel } from "#contracts/catalog/sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope, toSentence } from "#i18n/index.ts"
import { Icon, type IconName } from "#web/components/icon.tsx"
import { Group, InnerHeader, Row } from "#web/components/screens.tsx"
import { REVEAL_LIMIT } from "#web/lib/reveal.ts"
import { lessonNumber } from "#web/screens/catalog/lesson-tile-helper.ts"
import { useHashRedirect } from "#web/screens/classroom/use-hash-redirect.ts"

const t = scope(courses, "catalog.courses.teacher_lesson")

type TeacherLessonProps = {
  lesson: TeacherLessonModel
  backHref: string
  revisionHref: string
  /** L'ancre de la feuille → son adresse. */
  sheetHref: (domId: string) => string
}

/** `catalog/courses/_teacher_lesson` : la leçon de l'enseignant ; la fiche, le suivi de la classe, les feuilles. L'écran pose `inner`. */
export function TeacherLesson({ lesson, backHref, revisionHref, sheetHref }: TeacherLessonProps) {
  const { course, classroomName, hasRevision, gaps, prepare } = lesson
  useHashRedirect("fiche-de-revision", revisionHref)
  const number = lessonNumber(course.subtitle)
  const level = [course.levelName, course.seriesName].filter((name) => name?.trim()).join(" ")
  const subtitle = [number !== null && t(".number", { number }), course.materialName, classroomName ?? level].filter(Boolean).join(" · ")
  return (
    <div id="teacher_lesson" className="mx-auto w-full max-w-180 space-y-6 pb-6">
      <InnerHeader title={course.name} subtitle={subtitle} backHref={backHref} />
      {hasRevision && (
        <Group id="teacher_lesson_revise" title={t(".revise")} total={1}>
          <Row title={t(".revision")} href={revisionHref} icon={<Icon name="document-text" />} />
        </Group>
      )}
      {gaps && (
        <Group id="teacher_lesson_class" title={t(".in_class")} total={1}>
          <Row
            title={t(".pending", { count: gaps.pendingCount })}
            detail={`${namesOf(gaps)} · ${t(".lifted", { count: gaps.liftedCount })}`}
            href={`${revisionHref}#notion-gaps-${gaps.firstNotion}`}
            icon={<Icon name="user-group" />}
            tint="bg-warning-soft"
          />
        </Group>
      )}
      <Sheets
        id="prepare-interros"
        label={t(".interros")}
        sheets={prepare.interros}
        icon="clipboard-document-check"
        tint="bg-warning-soft"
        href={sheetHref}
      />
      <Sheets
        id="prepare-devoirs"
        label={t(".devoirs")}
        sheets={prepare.devoirs}
        icon="pencil-square"
        tint="bg-tint-lilac"
        href={sheetHref}
      />
      {prepare.bare.map(({ essentialSlug, title }) => (
        <span key={essentialSlug} className="sr-only" id={`notion-${essentialSlug}`} tabIndex={-1}>
          {title}
        </span>
      ))}
    </div>
  )
}

const namesOf = ({ names, pendingCount }: NonNullable<TeacherLessonModel["gaps"]>): string =>
  pendingCount > names.length
    ? t(".other_students", { names: toSentence(names), count: pendingCount - names.length })
    : toSentence(names)

type SheetsProps = {
  id: string
  label: string
  sheets: SheetCard[]
  icon: IconName
  tint: string
  href: TeacherLessonProps["sheetHref"]
}

const Sheets = ({ id, label, sheets, icon, tint, href }: SheetsProps) =>
  sheets.length > 0 && (
    <Group id={id} title={label} total={sheets.length}>
      {sheets.map((sheet, index) => (
        <Row
          key={sheet.domId}
          id={sheet.domId}
          title={titleOf(sheet)}
          href={href(sheet.domId)}
          detail={t(".exercises", { count: sheet.total })}
          value={sheet.assigned ? t(".assigned", { count: sheet.assigned, total: sheet.total }) : null}
          tint={tint}
          icon={<Icon name={icon} />}
          folded={index >= REVEAL_LIMIT}
        />
      ))}
    </Group>
  )

/** Un titre de sujet commence souvent par « Sujet 1 · » : le numéro est déjà écrit. */
const SUBJECT_PREFIX = /^Sujet\s+\d+(?:\s*[·:—–-]\s*|$)/i

function titleOf({ kind, number, title }: SheetCard): string {
  if (kind === "lesson_wide") return t(".interro", { number, name: t(".whole_lesson") })
  if (kind === "notion") return t(".interro", { number, name: title ?? "" })
  const topic = (title ?? "").replace(SUBJECT_PREFIX, "")
  return topic.trim() ? t(".subject", { number, name: topic }) : t(".subject_number", { number })
}
