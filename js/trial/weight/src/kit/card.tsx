import { cx, FOCUS, type Slot } from "../lib.tsx"
import { Icon, type IconName } from "./icon.tsx"

const PADDINGS = { none: "", sm: "p-4", md: "p-4 sm:p-6", lg: "p-5 sm:p-8" }

type CardProps = {
  title?: string
  subtitle?: string
  icon?: IconName
  href?: string
  padding?: keyof typeof PADDINGS
  heading?: "h1" | "h2" | "h3"
  actions?: Slot
  footer?: Slot
  className?: string
  children?: Slot
}

export function Card({ title, subtitle, icon, href, padding = "md", heading: Heading = "h2", ...slots }: CardProps) {
  const { actions, footer, className, children } = slots
  const Tag = href ? "a" : "div"
  return (
    <Tag
      {...(href && { href })}
      className={cx("block rounded-card border border-line bg-white shadow-card", PADDINGS[padding], href && "ui-card-link", className)}
    >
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
    </Tag>
  )
}

const DOTS = { green: "bg-signal-green", yellow: "bg-signal-yellow", red: "bg-signal-red", warning: "bg-warning-dot" }

type Face = { image: string; tint: string } | { text: string; tint: string } | { icon: IconName; tint: string }
type SubjectBubbleProps = { label: string; href: string; face: Face; shortLabel?: string; srSuffix?: string; signal?: keyof typeof DOTS }

/** Le nom court est seul visible ; le nom entier reste lu, et au survol. */
export function SubjectBubble({ label, href, face, shortLabel, srSuffix, signal }: SubjectBubbleProps) {
  const hidden = Boolean(shortLabel || "text" in face)
  return (
    <a
      href={href}
      title={hidden ? label : undefined}
      className={cx(
        "group flex min-h-tap flex-col items-center gap-1.5 rounded-ln px-0.5 text-center text-sm leading-tight font-medium text-ink focus-visible:outline-offset-2",
        FOCUS,
      )}
    >
      <span
        className={cx("grid size-15 place-items-center rounded-full transition group-active:scale-95", face.tint, signal && "relative")}
      >
        {"icon" in face && <Icon name={face.icon} size="lg" className="text-ink" />}
        {"text" in face && (
          <span className="px-1 text-sm leading-none font-medium text-ink" aria-hidden="true">
            {face.text}
          </span>
        )}
        {"image" in face && <img src={face.image} alt="" className="size-10" loading="lazy" />}
        {signal && (
          <span className={cx("absolute -top-0.5 -right-0.5 size-3.5 rounded-full ring-2 ring-white", DOTS[signal])} aria-hidden="true" />
        )}
      </span>
      {shortLabel && <span aria-hidden="true">{shortLabel}</span>}
      <span className={hidden ? "sr-only" : "break-words"}>{label}</span>
      {srSuffix && <span className="sr-only">{srSuffix}</span>}
    </a>
  )
}
