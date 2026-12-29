import { t } from "@texts"
import { cx, type Slot } from "../lib.tsx"
import { Button, Spinner } from "./button.tsx"
import { Icon, type IconName } from "./icon.tsx"

type EmptyStateProps = { title: string; description?: string; icon?: IconName; heading?: "p" | "h1"; actions?: Slot }

export function EmptyState({ title, description, icon = "inbox", heading: Heading = "p", actions }: EmptyStateProps) {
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

type ErrorStateProps = { title?: string; message?: string; retryLabel?: string; onRetry?: () => void }

export function ErrorState({ title, message, retryLabel, onRetry }: ErrorStateProps) {
  return (
    <div role="alert" className="flex flex-col items-center rounded-card border border-error/30 bg-error-soft px-6 py-10 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-white text-error">
        <Icon name="warning" size="lg" />
      </span>
      <p className="mt-4 font-display text-lg font-medium">{title ?? t("components.error_state.title")}</p>
      <p className="mt-1 max-w-sm text-sm text-mute">{message ?? t("components.error_state.message")}</p>
      {onRetry && (
        <div className="mt-5">
          <Button variant="secondary" icon="retry" onClick={onRetry}>
            {retryLabel ?? t("components.error_state.retry")}
          </Button>
        </div>
      )}
    </div>
  )
}

const WIDTHS = ["w-full", "w-5/6", "w-2/3"]
type LoadingStateProps = { label?: string; variant?: "spinner" | "skeleton"; lines?: number }

export function LoadingState({ label, variant = "spinner", lines = 3 }: LoadingStateProps) {
  const text = label ?? t("components.loading_state.label")
  if (variant === "spinner")
    return (
      <div role="status" aria-live="polite" className="flex items-center justify-center gap-3 py-10 text-mute">
        <Spinner size="lg" />
        <span className="text-sm font-medium">{text}</span>
      </div>
    )
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-3">
      <span className="sr-only">{text}</span>
      <div className="h-6 w-1/3 animate-pulse rounded-sm bg-mist" />
      {Array.from({ length: lines }, (_, line) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: des barres grises, sans identité
        <div key={line} className={cx("h-4 animate-pulse rounded-sm bg-mist", WIDTHS[line % WIDTHS.length])} />
      ))}
    </div>
  )
}
