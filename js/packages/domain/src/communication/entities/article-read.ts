import { strip } from "../../shared/natural-key.ts"

/** Les en-têtes de la requête, lus par leur nom (l'objet Headers convient). */
export type HeaderReader = { get(name: string): string | null | undefined }

/**
 * Un agent qui se déclare robot (l'aperçu de WhatsApp et de Facebook compris). « bot » compte suivi d'un séparateur ou
 * seul, jamais dans un nom de modèle : un téléphone CUBOT X30 est un lecteur.
 */
const ROBOTS = /bot(?:[/\-;)]|$)|\bbot\b|crawl|spider|slurp|facebookexternalhit|whatsapp|preview|curl|wget|python|headless/i
/** Les navigateurs annoncent un préchargement par l'un de ces en-têtes ; Safari, l'aperçu d'une page par « X-Purpose: preview ». */
const PURPOSE_HEADERS: readonly string[] = ["Sec-Purpose", "X-Sec-Purpose", "Purpose", "X-Purpose"]
const PREFETCH = /prefetch|preview/i

/** L'ouverture d'un article est-elle une lecture ? Ni robot qui se déclare, ni préchargement, ni aperçu. */
export const ArticleRead = {
  ROBOTS,
  PURPOSE_HEADERS,
  PREFETCH,
  isCountable({ userAgent, headers }: { userAgent: string | null; headers: HeaderReader }): boolean {
    if (userAgent === null || strip(userAgent) === "" || ROBOTS.test(userAgent)) return false
    return !PURPOSE_HEADERS.some((name) => PREFETCH.test(headers.get(name) ?? ""))
  },
}
