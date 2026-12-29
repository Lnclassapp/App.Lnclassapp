import { t } from "@texts"
import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from "react"
import { cx, type Slot } from "../lib.tsx"
import { Icon, type IconName, type IconSize, iconSize } from "./icon.tsx"

export function Spinner({ size = "md" }: { size?: IconSize }) {
  return (
    <svg className={cx(iconSize(size), "animate-spin")} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z" />
    </svg>
  )
}

const VARIANTS = {
  primary: "ui-button-primary",
  secondary: "ui-button-secondary",
  ghost: "ui-button-ghost",
  danger: "ui-button-danger",
}
const SIZES = { sm: "ui-button-sm", md: "ui-button-md", lg: "ui-button-lg" }

type Look = {
  variant?: keyof typeof VARIANTS
  size?: keyof typeof SIZES
  full?: boolean | undefined
  loading?: boolean | undefined
  disabled?: boolean | undefined
  icon?: IconName | undefined
  iconEnd?: IconName | undefined
  children?: Slot
}
type Native = Omit<ButtonHTMLAttributes<HTMLButtonElement> & AnchorHTMLAttributes<HTMLAnchorElement>, keyof Look | "type">
export type ButtonProps = Look & Native & { type?: "button" | "submit" | "reset" }

/** Bouton, ou lien avec « href ». Désactivé ou en chargement, un lien perd son adresse et reste annoncé. */
export function Button(props: ButtonProps) {
  const { variant = "primary", size = "md", full, loading, disabled, icon, iconEnd, children, className, href, type, ...rest } = props
  const inert = Boolean(disabled || loading)
  const iconScale = size === "sm" ? "sm" : "md"
  const attributes = {
    ...rest,
    className: cx("ui-button", VARIANTS[variant], SIZES[size], full && "w-full", className),
    "aria-busy": loading || undefined,
  }
  const content = (
    <>
      {loading ? (
        <>
          <Spinner size={iconScale} />
          <span className="sr-only">{t("components.button.loading")}</span>
        </>
      ) : (
        icon && <Icon name={icon} size={iconScale} />
      )}
      {children}
      {iconEnd && <Icon name={iconEnd} size={iconScale} />}
    </>
  )
  if (href === undefined)
    return (
      <button {...attributes} type={type ?? "button"} disabled={inert}>
        {content}
      </button>
    )
  if (inert)
    return (
      // biome-ignore lint/a11y/useValidAnchor: un lien inerte n'a pas d'adresse, comme ui_button
      <a {...attributes} role="link" aria-disabled="true">
        {content}
      </a>
    )
  return (
    <a {...attributes} href={href}>
      {content}
    </a>
  )
}
