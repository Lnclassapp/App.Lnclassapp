import { t } from "@texts"
import { FOCUS, type Slot } from "../lib.tsx"
import { Button } from "./button.tsx"
import { Icon } from "./icon.tsx"

type Back = { label: string; href: string }

export function BackLink({ label, href }: Back) {
  return (
    <nav aria-label={t("components.back_link.label")} className="mb-4 text-sm">
      <a
        href={href}
        className={`inline-flex min-h-tap max-w-full items-center gap-1.5 font-medium text-mute transition hover:text-ink ${FOCUS}`}
      >
        <Icon name="chevronLeftMini" size="sm" />
        <span className="truncate">{label}</span>
      </a>
    </nav>
  )
}

export function PageHeader({ title, subtitle, back, actions }: { title: string; subtitle?: string; back?: Back; actions?: Slot }) {
  return (
    <>
      {back && <BackLink {...back} />}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-medium tracking-tight text-balance sm:text-3xl">{title}</h1>
          {subtitle && <p className="mt-1 text-mute">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
      </div>
    </>
  )
}

type PaginationProps = { page: number; pages: number; href: (page: number) => string }

/** Rien s'il n'y a qu'une page ; un numéro hors des bornes est ramené dedans. */
export function Pagination({ page, pages, href }: PaginationProps) {
  if (pages <= 1) return null
  const at = Math.min(Math.max(page, 1), pages)
  const first = at === 1
  const last = at === pages
  return (
    <nav aria-label={t("components.pagination.label")} className="flex items-center justify-between gap-3">
      <Button variant="secondary" icon="chevronLeft" href={href(at - 1)} disabled={first} rel={first ? undefined : "prev"}>
        {t("components.pagination.previous")}
      </Button>
      <p className="text-sm text-mute" aria-current="page">
        {t("components.pagination.status", { page: at, pages })}
      </p>
      <Button variant="secondary" iconEnd="chevronRight" href={href(at + 1)} disabled={last} rel={last ? undefined : "next"}>
        {t("components.pagination.next")}
      </Button>
    </nav>
  )
}
