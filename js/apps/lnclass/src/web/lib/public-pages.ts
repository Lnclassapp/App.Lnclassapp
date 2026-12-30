import pages from "#i18n/generated/communication/public_pages.ts"
import { scope } from "#i18n/index.ts"
import type { PublicPage, ShellModel } from "./shell.ts"

const t = scope(pages, "public_pages.links")
const PATHS: Record<PublicPage, string> = {
  mission: "/mission",
  privacy: "/confidentialite",
  terms: "/conditions-utilisation",
  sales_terms: "/conditions-vente",
}

export type PublicLink = { label: string; href: string }

/** Les pages publiques en ligne parmi celles demandées, dans l'ordre du site. */
export const publicPageLinks = (
  { publicPages }: Pick<ShellModel, "publicPages">,
  wanted: readonly PublicPage[] = publicPages,
): PublicLink[] => publicPages.filter((page) => wanted.includes(page)).map((page) => ({ label: t(`.${page}`), href: PATHS[page] }))

/** Le blog, dès le premier article publié. */
export const blogLink = ({ blog }: Pick<ShellModel, "blog">): PublicLink | null => (blog ? { label: t(".blog"), href: "/blog" } : null)
