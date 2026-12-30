import components from "#i18n/generated/shared/components.ts"
import { scope } from "#i18n/index.ts"
import { useMaybeRouter } from "#web/lib/navigation-hooks.ts"
import { Button } from "./button.tsx"

const t = scope(components, "components.pagination")

/** `ui_pagination` : rien pour une seule page ; garde les filtres de l'adresse. */
export function Pagination({ page, pages, param = "page" }: { page: number; pages: number; param?: string }) {
  const location = useMaybeRouter()?.state.location
  if (pages <= 1) return null
  const current = Math.min(Math.max(page, 1), pages)
  const href = (target: number): string => {
    const query = new URLSearchParams(location?.searchStr)
    query.set(param, String(target))
    // Rails range les paramètres par nom.
    query.sort()
    return `${location?.pathname ?? ""}?${query}`
  }
  const previous = current > 1 ? href(current - 1) : undefined
  const next = current < pages ? href(current + 1) : undefined
  return (
    <nav aria-label={t(".label")} className="flex items-center justify-between gap-3">
      <Button href={previous} disabled={!previous} variant="secondary" icon="chevron-left" rel={previous && "prev"}>
        {t(".previous")}
      </Button>
      <p className="text-sm text-mute" aria-current="page">
        {t(".status", { page: current, pages })}
      </p>
      <Button href={next} disabled={!next} variant="secondary" iconEnd="chevron-right" rel={next && "next"}>
        {t(".next")}
      </Button>
    </nav>
  )
}
