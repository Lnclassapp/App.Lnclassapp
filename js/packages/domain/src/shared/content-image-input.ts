import { ArticleImageInput, type ImageCaps } from "../communication/dtos/article-image-input.ts"
import { ContentImage } from "./content-image.ts"

/** L'image d'une fiche ou d'une question : la vérification de l'image d'article, aux plafonds d'un contenu (300 Ko, 1200 px). */
export class ContentImageInput extends ArticleImageInput {
  static override readonly modelKey: string = "dtos/shared/content_image_input"

  protected override readonly caps: ImageCaps = {
    maxBytes: ContentImage.MAX_BYTES,
    maxSide: ContentImage.MAX_SIDE,
    heavyLimit: ContentImage.MAX_KILOBYTES,
  }
}
