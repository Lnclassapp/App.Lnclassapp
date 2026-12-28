import type { ComponentProps, ReactNode } from "react"
import { cx } from "#web/lib/cx.ts"
import { A } from "./a.tsx"
import { Icon, type IconName } from "./icon.tsx"

const PADDINGS = { none: null, sm: "p-4", md: "p-4 sm:p-6", lg: "p-5 sm:p-8" } as const

export type CardProps = Omit<ComponentProps<"div">, "title"> & {
  title?: ReactNode
  subtitle?: ReactNode
  icon?: IconName | undefined
  /** Toute la carte est un lien. */
  href?: string | undefined
  padding?: keyof typeof PADDINGS | undefined
  heading?: "h1" | "h2" | "h3" | "h4" | "p" | undefined
  /** `card.actions` : à droite du titre. */
  actions?: ReactNode
  /** `card.footer` : la rangée de boutons du bas. */
  footer?: ReactNode
}

/** `ui_card`. */
export function Card({
  title,
  subtitle,
  icon,
  href,
  padding = "md",
  heading: Heading = "h2",
  actions,
  footer,
  className,
  children,
  ...html
}: CardProps) {
  const classes = cx("block rounded-card border border-line bg-white shadow-card", PADDINGS[padding], href && "ui-card-link", className)
  const content = (
    <>
      {(title || actions) && (
        <div className="mb-4 flex items-start gap-3">
          {icon && (
            <span className="grid size-10 shrink-0 place-items-center rounded-ln bg-brand-soft text-brand-strong">
              <Icon name={icon} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            {title && <Heading className="font-display text-lg leading-tight font-medium">{title}</Heading>}
            {subtitle && <p className="mt-0.5 text-sm text-mute">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
      {footer && <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">{footer}</div>}
    </>
  )
  if (!href)
    return (
      <div {...html} className={classes}>
        {content}
      </div>
    )
  return (
    <A {...(html as unknown as ComponentProps<"a">)} href={href} className={classes}>
      {content}
    </A>
  )
}
