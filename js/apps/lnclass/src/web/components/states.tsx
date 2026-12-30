import type { ReactNode } from "react"
import components from "#i18n/generated/shared/components.ts"
import { scope } from "#i18n/index.ts"
import type { AProps } from "./a.tsx"
import { Button, type ButtonVariant } from "./button.tsx"
import { Icon, type IconName, Spinner } from "./icon.tsx"

const t = scope(components, "components")

type EmptyProps = {
  title: ReactNode
  description?: ReactNode
  icon?: IconName
  action?: { label: string; href: string; variant?: ButtonVariant; icon?: IconName }
  heading?: "p" | "h1" | "h2" | "h3"
  /** Des boutons à la place de `action`. */
  children?: ReactNode
}

/** `ui_empty_state`. */
export function EmptyState({ title, description, icon = "inbox", action, heading: Heading = "p", children }: EmptyProps) {
  const actions =
    children ??
    (action && (
      <Button href={action.href} variant={action.variant} icon={action.icon}>
        {action.label}
      </Button>
    ))
  return (
    <div className="flex flex-col items-center rounded-card border-2 border-dashed border-line bg-white/60 px-6 py-10 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-mist text-mute">
        <Icon name={icon} size="lg" />
      </span>
      <Heading className="mt-4 font-display text-lg font-medium">{title}</Heading>
      {description && <p className="mt-1 max-w-sm text-sm text-mute">{description}</p>}
      {actions && <div className="mt-5 flex flex-wrap justify-center gap-3">{actions}</div>}
    </div>
  )
}

type ErrorProps = {
  title?: ReactNode
  message?: ReactNode
  retryHref?: string
  retryLabel?: string
  retryMethod?: AProps["method"]
  onRetry?: () => void
}

/** `ui_error_state` ; `onRetry` relance sans changer d'adresse. */
export const ErrorState = ({ title, message, retryHref, retryLabel, retryMethod, onRetry }: ErrorProps) => (
  <div role="alert" className="flex flex-col items-center rounded-card border border-error/30 bg-error-soft px-6 py-10 text-center">
    <span className="grid size-14 place-items-center rounded-full bg-white text-error">
      <Icon name="exclamation-triangle" size="lg" />
    </span>
    <p className="mt-4 font-display text-lg font-medium">{title ?? t(".error_state.title")}</p>
    <p className="mt-1 max-w-sm text-sm text-mute">{message ?? t(".error_state.message")}</p>
    {(retryHref || onRetry) && (
      <div className="mt-5">
        <Button
          href={retryHref}
          method={retryMethod}
          variant="secondary"
          icon="arrow-path"
          onClick={
            onRetry &&
            ((event) => {
              event.preventDefault()
              onRetry()
            })
          }
        >
          {retryLabel ?? t(".error_state.retry")}
        </Button>
      </div>
    )}
  </div>
)

const WIDTHS = ["w-full", "w-5/6", "w-2/3"]

/** `ui_loading_state`. */
export function LoadingState({
  label,
  variant = "spinner",
  lines = 3,
}: {
  label?: string
  variant?: "spinner" | "skeleton"
  lines?: number
}) {
  if (variant === "spinner")
    return (
      <div role="status" aria-live="polite" className="flex items-center justify-center gap-3 py-10 text-mute">
        <Spinner size="lg" />
        <span className="text-sm font-medium">{label ?? t(".loading_state.label")}</span>
      </div>
    )
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-3">
      <span className="sr-only">{label ?? t(".loading_state.label")}</span>
      <div className="h-6 w-1/3 animate-pulse rounded-sm bg-mist" />
      {Array.from({ length: lines }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: des lignes décoratives, dans l'ordre
        <div key={index} className={`h-4 animate-pulse rounded-sm bg-mist ${WIDTHS[index % WIDTHS.length]}`} />
      ))}
    </div>
  )
}
