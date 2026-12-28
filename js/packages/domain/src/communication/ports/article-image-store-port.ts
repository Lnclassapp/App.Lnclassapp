import type { ContentStatus } from "../../shared/content-status.ts"

/** sgid : l'identifiant signé que cite le texte (pièce jointe Action Text) ; publicId : l'adresse de l'image. */
export type StoredImage = { readonly publicId: string; readonly sgid: string; readonly width: number; readonly height: number }
/** articleStatus : null pour une image rattachée à aucun article. */
export type ImageState = { readonly contentType: string; readonly articleStatus: ContentStatus | null }

export interface ArticleImageStorePort {
  /** Une nouvelle image, rattachée à aucun article. data : octets déjà vérifiés et sans métadonnées. */
  store(input: { data: Uint8Array; contentType: string; width: number; height: number }): Promise<StoredImage>
  /** Le format et l'état de l'article, sans lire le fichier (une requête). */
  find(input: { publicId: string }): Promise<ImageState | null>
  /** Les octets du fichier, lus sur le service ; null : image inconnue, ou fichier absent du bucket alors que la ligne existe. */
  download(input: { publicId: string }): Promise<Uint8Array | null>
  /** Supprime les images rattachées à aucun article et envoyées avant before, et purge leur fichier. → nombre supprimé. */
  purgeOrphans(input: { before: Date }): Promise<number>
}
