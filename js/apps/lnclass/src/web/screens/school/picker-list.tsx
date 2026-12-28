import type { ReactNode } from "react"
import studentRegistrations from "#i18n/generated/classroom/student_registrations.ts"
import { scope } from "#i18n/index.ts"
import { EmptyState, ErrorState } from "#web/components/states.tsx"
import type { RemoteList } from "./use-remote-list.ts"

const t = scope(studentRegistrations, "classroom.student_registrations.class_picker")

/**
 * Le cadre d'une liste de la cascade. Sans liste il reste vraiment vide (`:empty`) : l'étape montre alors « Choisis d'abord… »
 * (`peer-empty`). `rows` : null tant que le choix d'avant manque.
 */
export function PickerList<T>({
  id,
  list,
  rows,
  after,
  children,
}: {
  id: string
  list: RemoteList<T>
  rows: readonly unknown[] | null
  after?: ReactNode
  children: ReactNode
}) {
  return (
    <div id={id} className="peer block transition-opacity aria-busy:opacity-50" aria-live="polite" aria-busy={list.loading || undefined}>
      {list.failure ? (
        <ErrorState
          title={t(".load_error")}
          message={list.failure === "rate_limited" ? t(".rate_limited") : t(".load_error_message")}
          retryLabel={t(".retry")}
          onRetry={list.retry}
        />
      ) : (
        rows &&
        (rows.length === 0 ? (
          <EmptyState title={t(".not_found_title")} description={t(".not_found_description")} icon="academic-cap" />
        ) : (
          children
        ))
      )}
      {after}
    </div>
  )
}
