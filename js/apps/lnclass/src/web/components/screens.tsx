import { type ComponentProps, createContext, type ReactNode, useContext } from "react"
import screens from "#i18n/generated/shared/screens.ts"
import { scope } from "#i18n/index.ts"
import { cx } from "#web/lib/cx.ts"
import { REVEAL_LIMIT, useReveal } from "#web/lib/reveal.ts"
import { A } from "./a.tsx"
import { Icon } from "./icon.tsx"

const t = scope(screens, "shared.screens")
/** Vrai une fois « Voir plus » touché : les lignes `folded` se montrent ; à lire par une ligne dessinée par l'écran. */
export const Unfolded = createContext(false)

type GroupProps = {
  id: string
  title?: ReactNode
  /** Le nom lu d'un groupe sans titre. */
  label?: string
  /** Le nombre de lignes ; au-delà de `revealLimit`, l'écran passe `folded` aux suivantes. */
  total: number
  revealLimit?: number
  titleLgOnly?: boolean
  children: ReactNode
}

/** `shared/screens/_group` : une carte blanche de lignes, et « Voir plus (n) ». */
export function Group({ id, title, label, total, revealLimit = REVEAL_LIMIT, titleLgOnly = false, children }: GroupProps) {
  const reveal = useReveal(total, { limit: revealLimit })
  return (
    <section id={id} aria-labelledby={title ? `${id}_title` : undefined} aria-label={title ? undefined : label}>
      {title && (
        <h2
          id={`${id}_title`}
          className={
            titleLgOnly
              ? "sr-only lg:not-sr-only lg:px-4 lg:pb-2 lg:text-sm lg:font-semibold lg:text-mute"
              : "px-4 pb-2 text-sm font-semibold text-mute"
          }
        >
          {title}
        </h2>
      )}
      <div className="overflow-hidden rounded-card bg-white py-1">
        <Unfolded value={reveal.left === 0}>
          <ul ref={reveal.ref}>{children}</ul>
        </Unfolded>
        {total > revealLimit && (
          <>
            {reveal.left > 0 && (
              <button
                type="button"
                onClick={reveal.more}
                className="flex min-h-tap w-full items-center justify-center px-4 text-base font-semibold text-brand-strong hover:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
              >
                {t(".more", { count: reveal.left })}
              </button>
            )}
            <p className="sr-only" role="status" aria-live="polite">
              {reveal.message}
            </p>
          </>
        )}
      </div>
    </section>
  )
}

type RowProps = {
  id?: string
  title: ReactNode
  href?: string | null
  icon?: ReactNode
  tint?: string
  detail?: ReactNode
  value?: string | number | null
  trailing?: ReactNode
  /** Cachée jusqu'à « Voir plus » : `folded={index >= REVEAL_LIMIT}`. */
  folded?: boolean
  linkTitle?: boolean
  ariaLabel?: string
  /** `link_data` et autres attributs du lien. */
  link?: Omit<ComponentProps<typeof A>, "href" | "children">
}

const ROW = "flex min-h-tap items-center gap-3 px-4 py-2.5"
const ROW_LINK =
  "transition hover:bg-mist active:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"

/** `shared/screens/_row`. */
export function Row(props: RowProps) {
  const {
    id,
    title,
    href,
    icon,
    tint = "bg-brand-soft",
    detail,
    value,
    trailing,
    folded = false,
    linkTitle = false,
    ariaLabel,
    link,
  } = props
  const unfolded = useContext(Unfolded)
  const text = value === null || value === undefined ? "" : String(value)
  const content = (
    <>
      {icon && (
        <span className={cx("grid size-10 shrink-0 place-items-center rounded-ln text-brand-strong", tint)} aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span
          className={cx("block text-base leading-snug text-pretty", linkTitle ? "font-semibold text-brand-strong" : "font-medium text-ink")}
        >
          {title}
        </span>
        {detail && <span className="block text-sm text-mute">{detail}</span>}
      </span>
      {trailing && <span className="shrink-0 text-sm">{trailing}</span>}
      {/* Une valeur courte (« 0/4 ») reste en 16 px ; une échéance passe en 14 px, sur 112 px au plus. */}
      {text && (
        <span
          className={cx(
            [...text].length > 6 ? "max-w-28 text-sm leading-snug text-mute" : "shrink-0 text-base font-bold text-ink tabular-nums",
            "text-right",
          )}
        >
          {text}
        </span>
      )}
    </>
  )
  return (
    <li id={id} hidden={folded && !unfolded}>
      {href ? (
        <A preload={false} aria-label={ariaLabel} {...link} href={href} className={`${ROW} ${ROW_LINK}`}>
          {content}
        </A>
      ) : (
        // biome-ignore lint/a11y/useAriaPropsSupportedByRole: même attribut que la vue Rails
        <div className={ROW} aria-label={ariaLabel}>
          {content}
        </div>
      )}
    </li>
  )
}

type InnerHeaderProps = {
  title: ReactNode
  backHref?: string | null
  /** Le nom du chemin de retour, s'il compte comme une navigation. */
  backLabel?: string
  actions?: ReactNode
  subtitle?: ReactNode
}

/** `shared/screens/_inner_header` : la flèche de retour, le titre, une action. */
export function InnerHeader({ title, backHref, backLabel, actions, subtitle }: InnerHeaderProps) {
  const back = backHref && (
    <A
      href={backHref}
      id="inner_back"
      aria-label={t(".back")}
      className="-ml-3 grid size-tap shrink-0 place-items-center rounded-full text-ink focus-visible:outline-2 focus-visible:outline-brand"
    >
      <Icon name="arrow-left" size="xl" />
    </A>
  )
  return (
    <header className="pb-2">
      <div className="flex items-center gap-1">
        {back && backLabel ? <nav aria-label={backLabel}>{back}</nav> : back}
        <h1 className="min-w-0 flex-1 text-2xl leading-tight font-bold text-balance text-ink">{title}</h1>
        {actions && <div className="-mr-3 shrink-0">{actions}</div>}
      </div>
      {subtitle && (
        <p id="inner_subtitle" className="pl-10 text-sm text-mute">
          {subtitle}
        </p>
      )}
    </header>
  )
}
