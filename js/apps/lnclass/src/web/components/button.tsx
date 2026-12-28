import type { ComponentProps, ReactNode } from "react"
import components from "#i18n/generated/shared/components.ts"
import { scope } from "#i18n/index.ts"
import type { Method } from "#web/lib/api.ts"
import { cx } from "#web/lib/cx.ts"
import { useForm } from "#web/lib/forms.ts"
import { A } from "./a.tsx"
import { ModalLink } from "./frame.tsx"
import { Icon, type IconName, Spinner } from "./icon.tsx"

const t = scope(components, "components.button")

const VARIANTS = {
  primary: "ui-button-primary",
  secondary: "ui-button-secondary",
  ghost: "ui-button-ghost",
  danger: "ui-button-danger",
} as const
const SIZES = { sm: "ui-button-sm", md: "ui-button-md", lg: "ui-button-lg" } as const
const ICONS = { sm: "sm", md: "md", lg: "md" } as const

export type ButtonVariant = keyof typeof VARIANTS
export type ButtonSize = keyof typeof SIZES
export type ButtonProps = Omit<ComponentProps<"button">, "type"> & {
  variant?: ButtonVariant | undefined
  size?: ButtonSize | undefined
  /** Avec une adresse, le bouton est un lien. */
  href?: string | null | undefined
  /** Avec `href` : le lien envoie une écriture (`data-turbo-method`). */
  method?: Exclude<Method, "get"> | undefined
  type?: "button" | "submit" | "reset" | undefined
  icon?: IconName | undefined
  iconEnd?: IconName | undefined
  /** Avec `href` : l'écran s'ouvre en fenêtre par-dessus la page (`data-turbo-frame="modal"`). */
  modal?: boolean | undefined
  loading?: boolean | undefined
  full?: boolean | undefined
  target?: string | undefined
  rel?: string | undefined
  download?: string | boolean | undefined
  preload?: boolean | undefined
  top?: boolean | undefined
}

/** `ui_button`. */
export function Button(props: ButtonProps) {
  const {
    variant = "primary",
    size = "md",
    href,
    type = "button",
    icon,
    iconEnd,
    disabled = false,
    loading = false,
    method,
    modal = false,
    full = false,
  } = props
  const { children, className, target, rel, download, preload, top, ...html } = withoutOwnProps(props)
  const classes = cx("ui-button", VARIANTS[variant], SIZES[size], full && "w-full", className)
  const { pending } = useForm()
  // Un envoi en cours désactive son bouton, comme Turbo.
  const inert = disabled || loading || (type === "submit" && pending)
  const content: ReactNode = (
    <>
      {loading ? (
        <>
          <Spinner size={ICONS[size]} />
          <span className="sr-only">{t(".loading")}</span>
        </>
      ) : (
        icon && <Icon name={icon} size={ICONS[size]} />
      )}
      {children}
      {iconEnd && <Icon name={iconEnd} size={ICONS[size]} />}
    </>
  )
  const busy = loading || html["aria-busy"] || undefined
  if (href === undefined)
    return (
      <button {...html} type={type} disabled={inert} className={classes} aria-busy={busy}>
        {content}
      </button>
    )
  const link = html as unknown as ComponentProps<"a">
  // Un lien inerte garde sa place et son nom, sans adresse.
  if (inert || href === null)
    return (
      <a {...link} role="link" aria-disabled="true" className={classes} aria-busy={busy}>
        {content}
      </a>
    )
  if (modal)
    return (
      <ModalLink {...link} href={href} className={classes}>
        {content}
      </ModalLink>
    )
  return (
    <A {...link} href={href} method={method} target={target} rel={rel} download={download} preload={preload} top={top} className={classes}>
      {content}
    </A>
  )
}

function withoutOwnProps({ variant, size, href, type, icon, iconEnd, disabled, loading, method, modal, full, ...rest }: ButtonProps) {
  return rest
}
