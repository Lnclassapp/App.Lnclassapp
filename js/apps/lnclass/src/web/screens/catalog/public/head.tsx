import catalog from "#i18n/generated/catalog/public.ts"
import { scope } from "#i18n/index.ts"
import { asset } from "#web/lib/asset.ts"

const t = scope(catalog, "catalog.public.head")

export type PublicHeadProps = {
  title: string
  description: string
  /** Adresse absolue, sur l'hôte canonique. */
  canonical: string
  /** Une page sans aucun cours reste lisible, mais hors des moteurs de recherche. */
  index: boolean
}

/** Ce que lisent les moteurs de recherche et l'aperçu d'un lien partagé ; React remonte ces balises dans l'en-tête du document. */
export const PublicHead = ({ title, description, canonical, index }: PublicHeadProps) => (
  <>
    {!index && <meta name="robots" content="noindex" />}
    <meta name="description" content={description} />
    <link rel="canonical" href={canonical} />
    <meta property="og:site_name" content="Lnclass" />
    <meta property="og:locale" content="fr_FR" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content={title} />
    <meta property="og:description" content={description} />
    <meta property="og:url" content={canonical} />
    <meta property="og:image" content={new URL(asset("blog/partage.png"), canonical).href} />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content={t(".image_alt")} />
  </>
)
