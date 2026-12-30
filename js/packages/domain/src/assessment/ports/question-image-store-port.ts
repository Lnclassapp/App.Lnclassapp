export type StoredImage = { readonly publicId: string; readonly width: number; readonly height: number }

/** exercisePublicId : l'exercice de la question qui porte l'image, null tant qu'aucun enregistrement ne la rattache. */
export type ImageState = { readonly contentType: string; readonly exercisePublicId: string | null }

export interface QuestionImageStorePort {
  /** Une nouvelle image, rattachée à aucune question. data : octets déjà vérifiés et sans métadonnées. */
  store(input: { data: Uint8Array; contentType: string; width: number; height: number }): Promise<StoredImage>
  /** Le format et l'exercice, sans lire le fichier (une requête). */
  find(input: { publicId: string }): Promise<ImageState | null>
  /** Les octets du fichier, lus sur le service ; null si l'image est inconnue. */
  download(input: { publicId: string }): Promise<Uint8Array | null>
  /** Supprime les images rattachées à aucune question et envoyées avant before, fichier compris. → nombre supprimé */
  purgeOrphans(input: { before: Date }): Promise<number>
}
