import { ICONS_VERSION } from "#web/components/icon-names.gen.ts"

/** Une image de `app/assets/images` : `asset("subjects/maths.svg")`. */
export const asset = (path: string): string => `/images/${path}?v=${__ASSETS_VERSION__}`

export const iconHref = (variant: string, name: string): string => `/icons/${variant}.svg?v=${ICONS_VERSION}#${name}`
