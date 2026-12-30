import { cx } from "#web/lib/cx.ts"
import { ROLE_FILL } from "#web/lib/navigation.ts"

const MAX_SEGMENTS = 30

/** `ui_progress` : une case par étape, 30 au plus. */
export function Progress({ done, total, label }: { done: number; total: number; label?: string | undefined }) {
  const max = Math.max(Math.trunc(total), 0)
  const now = Math.min(Math.max(Math.trunc(done), 0), max)
  const segments = Math.min(max, MAX_SEGMENTS)
  const filled = max === 0 ? 0 : Math.round((now * segments) / max)
  return (
    <div
      className="flex h-2 w-full overflow-hidden rounded-full bg-line"
      role="progressbar"
      aria-valuenow={now}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-label={label}
    >
      {Array.from({ length: segments }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: des cases identiques, dans l'ordre
        <span key={index} className={cx("flex-1", index < filled && ROLE_FILL)} />
      ))}
    </div>
  )
}
