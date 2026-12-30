import type { Result } from "../../shared/result.ts"
import type { ArticleInput } from "../dtos/article-input.ts"
import type { Article } from "../entities/article.ts"

export interface ArticleRepositoryPort {
  /** Tous états. cover : sans alt (celui de la couverture est Article.coverAlt) ; images : dans l'ordre du texte, chacune avec son alt. */
  findByPublicId(input: { publicId: string }): Promise<Article | null>
  /**
   * Un brouillon de authorId, horodaté at, dont le slug suit le titre (-2, -3… ; figé). Dans la transaction : le texte est
   * assaini, la couverture et les images qu'il cite sont rattachées, avec leurs textes de remplacement (dto.imageAlts).
   * Échecs, rien n'est écrit : invalid { cover_public_id: ["invalid"] } (couverture inconnue ou d'un autre article) ;
   * invalid { body: ["image_unreadable"] } (sgid illisible) ; conflict { base: ["write_failed"] } (slug pris deux fois de
   * suite par des créations simultanées, ou image prise entre-temps par un autre article).
   */
  create(input: { dto: ArticleInput; authorId: number; at: Date }): Promise<Result<Article>>
  /**
   * Titre, résumé, texte, signature, couverture et textes de remplacement ; slug et état inchangés. Les images rattachées
   * que l'article ne cite plus sont supprimées, leur fichier purgé après validation. Mêmes échecs invalid que create.
   */
  update(input: { id: number; dto: ArticleInput; at: Date }): Promise<Result<Article>>
  /**
   * published : published_at = COALESCE(published_at, at), archived_at = NULL ; archived : archived_at = at. Ne s'écrit que si
   * l'article est encore dans un état de départ admis. → false : un geste concurrent l'a déjà fait, rien n'est réécrit.
   */
  transition(input: { id: number; to: "published" | "archived"; at: Date }): Promise<boolean>
  /** Une requête, sans transaction ni verrou ; updated_at intact. → false si l'article n'est pas publié. */
  incrementReads(input: { articleId: number }): Promise<boolean>
}
