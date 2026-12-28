import type { ReactNode } from "react"

export const cx = (...names: (string | false | null | undefined)[]): string => names.filter(Boolean).join(" ")

/** « children » absent et vide se valent : les emplacements d'un composant sont tous facultatifs. */
export type Slot = ReactNode | undefined

export const FOCUS = "focus-visible:outline-2 focus-visible:outline-brand"
