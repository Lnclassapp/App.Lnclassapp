import type { ReactNode } from "react"
import components from "#i18n/generated/shared/components.ts"
import { scope } from "#i18n/index.ts"
import { A } from "./a.tsx"
import { Icon } from "./icon.tsx"

const t = scope(components, "components")

/** `ui_back_link`. */
export const BackLink = ({ label, href, preload }: { label: ReactNode; href: string; preload?: boolean }) => (
  <nav aria-label={t(".back_link.label")} className="mb-4 text-sm">
    <A
      href={href}
      preload={preload}
      className="inline-flex min-h-tap max-w-full items-center gap-1.5 font-medium text-mute transition hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
    >
      <Icon name="chevron-left" variant="mini" size="sm" />
      <span className="truncate">{label}</span>
    </A>
  </nav>
)

type HeaderProps = {
  title: ReactNode
  subtitle?: ReactNode
  back?: { label: ReactNode; href: string } | null | undefined
  children?: ReactNode
}

/** `ui_page_header` ; les boutons à droite sont ses enfants. */
export const PageHeader = ({ title, subtitle, back, children }: HeaderProps) => (
  <>
    {back && <BackLink {...back} />}
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-medium tracking-tight text-balance sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-mute">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-3">{children}</div>}
    </div>
  </>
)
