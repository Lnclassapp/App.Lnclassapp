import type { ButtonHTMLAttributes } from "react"

const VARIANTS = { primary: "ui-button-primary", secondary: "ui-button-secondary", ghost: "ui-button-ghost" }
const SIZES = { md: "ui-button-md", lg: "ui-button-lg" }

type Look = { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES; full?: boolean }

export const buttonClass = ({ variant = "primary", size = "md", full = false }: Look): string =>
  `ui-button ${VARIANTS[variant]} ${SIZES[size]}${full ? " w-full" : ""}`

export function Button({ variant, size, full, className = "", ...attributes }: Look & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`${buttonClass({ variant: variant ?? "primary", size: size ?? "md", full: full ?? false })} ${className}`}
      {...attributes}
    />
  )
}
