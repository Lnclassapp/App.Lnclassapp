import { ONLINE_PAGES, PUBLIC_PAGE_PATHS, type PublicPageModel, type PublicPageName } from "#contracts/communication/pages.ts"
import type { Router, RoutesFile } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"

/** Hors ligne, la page n'existe pas : même 404 qu'une adresse inconnue, aucun indice de son contenu. */
export const publicPages =
  (online: readonly PublicPageName[]): RoutesFile =>
  (router: Router) => {
    for (const page of Object.keys(PUBLIC_PAGE_PATHS) as PublicPageName[])
      router.get(`/api${PUBLIC_PAGE_PATHS[page]}`, open(), (c) => (online.includes(page) ? c.json<PublicPageModel>({ page }) : notFound(c)))
  }

export default publicPages(ONLINE_PAGES)
