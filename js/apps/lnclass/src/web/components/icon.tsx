import { iconHref } from "#web/lib/asset.ts"
import { cx } from "#web/lib/cx.ts"
import type { IconName } from "./icon-names.gen.ts"

export type { IconName }
export const ICON_SIZES = { sm: "size-4", md: "size-5", lg: "size-6", xl: "size-8" } as const
export type IconProps = {
  name: IconName
  variant?: "outline" | "solid" | "mini"
  size?: keyof typeof ICON_SIZES
  /** Le nom lu par les lecteurs d'écran ; sans lui, l'icône est décorative. */
  label?: string
  className?: string | undefined
}

/** `ui_icon` : un symbole du fichier d'icônes, gardé une fois pour toutes par le navigateur. */
export function Icon({ name, variant = "outline", size = "md", label, className }: IconProps) {
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true }
  return (
    // biome-ignore lint/a11y/noSvgWithoutTitle: décorative, ou nommée par aria-label
    <svg className={cx("shrink-0", ICON_SIZES[size], className)} {...a11y} focusable="false">
      <use href={iconHref(variant, name)} />
    </svg>
  )
}

export function Spinner({ size = "md" }: { size?: keyof typeof ICON_SIZES }) {
  return (
    <svg className={`${ICON_SIZES[size]} animate-spin`} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z" />
    </svg>
  )
}
