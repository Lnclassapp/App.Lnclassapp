import { sql } from "@lnclass/db"

export const ArticleSignature = {
  /**
   * Nom de l'auteur d'un article public, NULL s'il signe « L'équipe Lnclass » ou si son compte est anonymisé (ADR-0036, ADR-0074
   * §4.8). À lire après une jointure de articles sur users. La gestion du blog (UDR-0067), elle, lit le nom réel.
   */
  AUTHOR_NAME: sql<string | null>`CASE WHEN articles.signature = 'author' AND users.anonymized_at IS NULL
    THEN users.first_name || ' ' || users.last_name END`,
}
