import { coursesPath, type LessonCardRow, type LessonCardsPage, type LessonNotionRow } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Icon } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"
import { REVEAL_LIMIT, useReveal } from "#web/lib/reveal.ts"
import { Progress } from "./course-card.tsx"
import { lessonLabel } from "./course-names.ts"
import { NextPage } from "./next-page.tsx"

const t = scope(courses, "catalog.courses")

type LessonCardsProps = { page: LessonCardsPage; q: string | undefined; nested?: boolean }

/** `catalog/courses/_lesson_cards` : les leçons d'une matière de l'élève sur ordinateur, deux colonnes, puis la page suivante. */
export function LessonCards({ page: { rows, page, pages, material }, q, nested = false }: LessonCardsProps) {
  const next = page + 1
  return (
    <>
      <ul
        id={nested ? `lessons_list_page_${page}` : "lessons_list"}
        className={cx("grid items-start gap-5 lg:grid-cols-2", nested && "mt-5")}
      >
        {rows.map((course) => (
          <LessonCard key={course.slug} course={course} />
        ))}
      </ul>
      {page < pages && (
        <NextPage<LessonCardsPage>
          frame="lessons"
          number={next}
          href={coursesPath({ material, page: next, ...(q && { q }) })}
          className="mt-5 block"
        >
          {(following) => <LessonCards page={following} q={q} nested />}
        </NextPage>
      )}
    </>
  )
}

/** « LEÇON N », le titre, l'avancement, puis les notions : trois, et « Voir les N fiches ». */
function LessonCard({ course: { slug, name, subtitle, progress, essentials } }: { course: LessonCardRow }) {
  const { ref, item, left, more, message } = useReveal(essentials.length)
  const lesson = lessonLabel(subtitle)
  return (
    <li id={`lesson_${slug}`} className="rounded-card border border-line bg-white shadow-card">
      <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0">
          {lesson && <p className="text-xs tracking-wide text-mute uppercase">{lesson}</p>}
          <h2 className="font-display text-base font-medium text-balance text-ink">
            <A href={`/courses/${slug}`} preload={false} className="hover:underline focus-visible:outline-2 focus-visible:outline-brand">
              {name}
            </A>
          </h2>
        </div>
        <Progress progress={progress} />
      </div>
      {essentials.length > 0 && (
        <ul ref={ref} className="divide-y divide-line border-t border-line">
          {essentials.map((essential, index) => (
            <EssentialRow key={essential.slug} essential={essential} courseSlug={slug} {...item(index)} />
          ))}
        </ul>
      )}
      {essentials.length > REVEAL_LIMIT && (
        <>
          {left > 0 && (
            <button
              type="button"
              onClick={more}
              className="flex min-h-tap w-full items-center border-t border-line px-5 text-left text-sm text-brand-strong hover:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
            >
              {t(".course_card.more_essentials", { count: essentials.length })}
            </button>
          )}
          <p className="sr-only" role="status" aria-live="polite">
            {message}
          </p>
        </>
      )}
    </li>
  )
}

type EssentialRowProps = { essential: LessonNotionRow; courseSlug: string; hidden: boolean }

/** `catalog/courses/_essential_row` : la notion mène à son ancre dans la leçon ; elle n'a plus de page (ADR-0113). */
const EssentialRow = ({ essential: { slug, name, review }, courseSlug, hidden }: EssentialRowProps) => (
  <li id={`lesson_essential_${slug}`} hidden={hidden}>
    <A
      href={`/courses/${courseSlug}#notion-${slug}`}
      preload={false}
      className="group flex min-h-tap items-center gap-3 px-5 py-2 transition hover:bg-mist active:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
    >
      <span className="min-w-0 flex-1 text-sm text-pretty text-ink">{name}</span>
      {review && (
        <Badge tone="brand" size="sm">
          {t(".essential_row.review")}
        </Badge>
      )}
      <Icon name="chevron-right" variant="mini" className="text-mute transition group-hover:translate-x-0.5" />
    </A>
  </li>
)
