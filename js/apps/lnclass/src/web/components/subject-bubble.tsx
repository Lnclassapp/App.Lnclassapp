import { asset } from "#web/lib/asset.ts"
import { cx } from "#web/lib/cx.ts"
import type { Illustration } from "#web/lib/subjects.ts"
import { A, type AProps } from "./a.tsx"
import { Icon, type IconName } from "./icon.tsx"

export { levelTint, subjectIllustration, subjectShortLabel } from "#web/lib/subjects.ts"

const SIGNALS = { green: "bg-signal-green", yellow: "bg-signal-yellow", red: "bg-signal-red", warning: "bg-warning-dot" } as const

export type SubjectBubbleProps = {
  label: string
  href: string
  /** `subjectIllustration(slug)` ; sinon `text` ou `icon`, avec `tint`. */
  illustration?: Illustration
  /** Le seul libellé visible ; `label` reste lu et en info-bulle. */
  shortLabel?: string | null
  /** Complète le nom lu : l'état que dit la pastille. */
  srSuffix?: string | null
  id?: string
  signal?: keyof typeof SIGNALS | null
  text?: string
  tint?: string
  icon?: IconName
  /** `link_html` : attributs ajoutés au lien. */
  link?: Omit<AProps, "href" | "children">
}

/** `ui_subject_bubble` : le rond teinté d'une matière, d'un niveau ou d'une action, son libellé dessous. */
export function SubjectBubble({ label, href, illustration, shortLabel, srSuffix, id, signal, text, tint, icon, link }: SubjectBubbleProps) {
  const hiddenLabel = Boolean(shortLabel || text)
  return (
    <A
      {...link}
      href={href}
      id={id}
      title={hiddenLabel ? label : undefined}
      className="group flex min-h-tap flex-col items-center gap-1.5 rounded-ln px-0.5 text-center text-sm leading-tight font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      <span
        className={cx(
          "grid size-15 place-items-center rounded-full transition group-active:scale-95",
          text || icon ? tint : illustration?.tint,
          signal && "relative",
        )}
      >
        {icon ? (
          <Icon name={icon} size="lg" className="text-ink" />
        ) : text ? (
          <span className="px-1 text-sm leading-none font-medium text-ink" aria-hidden="true">
            {text}
          </span>
        ) : (
          illustration && <img src={asset(illustration.path)} alt="" className="size-10" aria-hidden="true" loading="lazy" />
        )}
        {signal && (
          <span className={`absolute -top-0.5 -right-0.5 size-3.5 rounded-full ring-2 ring-white ${SIGNALS[signal]}`} aria-hidden="true" />
        )}
      </span>
      {shortLabel && <span aria-hidden="true">{shortLabel}</span>}
      <span className={hiddenLabel ? "sr-only" : "break-words"}>{label}</span>
      {srSuffix && <span className="sr-only">{srSuffix}</span>}
    </A>
  )
}
