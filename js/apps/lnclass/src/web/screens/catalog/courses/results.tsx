import type { ReactNode } from "react"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Button } from "#web/components/button.tsx"
import { EmptyState } from "#web/components/states.tsx"

const t = scope(courses, "catalog.courses.index")

type ResultsBarProps = { id: string; total: string; totalClassName: string; resetId: string; resetHref: string | null }

/** Le nombre de leçons trouvées, et « Tout voir » pendant une recherche. */
export const ResultsBar = ({ id, total, totalClassName, resetId, resetHref }: ResultsBarProps) => (
  <div className="mb-3 flex items-center justify-between gap-3">
    <p id={id} className={totalClassName} aria-live="polite">
      {total}
    </p>
    {resetHref && (
      <A href={resetHref} id={resetId} keepScroll className="inline-flex min-h-tap items-center px-2 text-sm font-medium text-brand-strong">
        {t(".reset")}
      </A>
    )}
  </div>
)

/** Rien ne correspond : « Effacer la recherche ». */
export const NoMatch = ({ description, resetHref }: { description: string; resetHref: string }) => (
  <EmptyState title={t(".no_match_title")} description={description} icon="magnifying-glass">
    <Button href={resetHref} variant="secondary" icon="x-mark">
      {t(".clear_search")}
    </Button>
  </EmptyState>
)
export const NoLesson = (): ReactNode => <EmptyState title={t(".empty_title")} description={t(".empty_description")} icon="book-open" />
export const NoClassroom = (): ReactNode => (
  <EmptyState title={t(".no_class_title")} description={t(".no_class_description")} icon="user-group" />
)
