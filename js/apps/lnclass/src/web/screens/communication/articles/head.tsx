import type { ArticleImageModel } from "#contracts/communication/articles.ts"
import texts from "#i18n/generated/communication/articles.ts"
import { scope } from "#i18n/index.ts"
import { asset } from "#web/lib/asset.ts"
import { articleImageSrc } from "../articles-helper.ts"

const t = scope(texts, "communication.articles.head")

type HeadProps = {
  title: string
  description: string | null
  /** Adresse absolue, sur l'hôte canonique. */
  canonical: string
  image?: ArticleImageModel | null
  /** Présente : la page d'un article ; absente : la liste. */
  publishedOn?: string | null
}

/** Ce que lisent les moteurs de recherche et l'aperçu d'un lien partagé (BL-03). */
export function ArticlesHead({ title, description, canonical, image, publishedOn }: HeadProps) {
  const share = image
    ? { src: articleImageSrc(image.publicId), width: image.width, height: image.height, alt: image.alt }
    : { src: asset("blog/partage.png"), width: 1200, height: 630, alt: t(".default_image_alt") }
  return (
    <>
      <meta name="description" content={description ?? undefined} />
      <link rel="canonical" href={canonical} />
      <meta property="og:site_name" content="Lnclass" />
      <meta property="og:locale" content="fr_FR" />
      <meta property="og:type" content={publishedOn ? "article" : "website"} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description ?? undefined} />
      <meta property="og:url" content={canonical} />
      <meta property="og:image" content={new URL(share.src, canonical).href} />
      <meta property="og:image:width" content={String(share.width)} />
      <meta property="og:image:height" content={String(share.height)} />
      <meta property="og:image:alt" content={share.alt ?? undefined} />
      {publishedOn && <meta property="article:published_time" content={publishedOn} />}
    </>
  )
}

/** Un brouillon en aperçu ou un article retiré : hors des moteurs de recherche, sans aperçu de partage. */
export const Unlisted = () => <meta name="robots" content="noindex, nofollow" />
