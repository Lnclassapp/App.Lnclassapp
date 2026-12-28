/** Les pages publiques et leur adresse, dans l'ordre du pied de page, de /aide et de la carte d'aide. */
export const PUBLIC_PAGE_PATHS = {
  mission: "/mission",
  privacy: "/confidentialite",
  terms: "/conditions-utilisation",
  sales_terms: "/conditions-vente",
} as const
export type PublicPageName = keyof typeof PUBLIC_PAGE_PATHS

/** Liste fermée des pages en ligne ; hors d'elle, une page répond 404 et aucun lien n'y mène. */
export const ONLINE_PAGES: readonly PublicPageName[] = ["mission", "privacy", "terms", "sales_terms"]

/** Le texte de la page vient de ses traductions ; le serveur dit seulement qu'elle est en ligne. */
export type PublicPageModel = { page: PublicPageName }
