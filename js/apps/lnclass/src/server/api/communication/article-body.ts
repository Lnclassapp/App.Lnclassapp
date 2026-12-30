import { db } from "@lnclass/db"
import { type DefaultTreeAdapterTypes, defaultTreeAdapter, html as parse5Html, parseFragment, serialize } from "parse5"
import { keys } from "#server/config.ts"
import { attachmentsOf, canonicalHtml } from "#server/infrastructure/communication/repositories/article-html.ts"
import { ARTICLE_IMAGE } from "#server/infrastructure/communication/repositories/article-image-store.ts"
import { parseAttachableSgid } from "#server/infrastructure/shared/global-id.ts"
import { RichTextSanitizer } from "#server/infrastructure/shared/rich-text-sanitizer.ts"

type Element = DefaultTreeAdapterTypes.Element
type ParentNode = DefaultTreeAdapterTypes.ParentNode
type Image = { publicId: string; alt: string | null; width: number; height: number; contentType: string; byteSize: number }
type Images = ReadonlyMap<number, Image>

const ATTACHMENT = "action-text-attachment"
/** Le partiel action_text/attachables/_missing_attachable : l'image citée n'existe plus. */
const MISSING = "☒"
/** Attribut d'une pièce jointe → sa clé dans Trix, dans l'ordre d'Action Text ; caption et presentation vont à part. */
const TRIX_KEYS = [
  ["sgid", "sgid"],
  ["content-type", "contentType"],
  ["url", "url"],
  ["href", "href"],
  ["filename", "filename"],
  ["filesize", "filesize"],
  ["width", "width"],
  ["height", "height"],
  ["previewable", "previewable"],
  ["content", "content"],
] as const
const COMPOSED_KEYS = ["caption", "presentation"] as const

const adapter = defaultTreeAdapter
const element = (tagName: string, attributes: Readonly<Record<string, string>> = {}): Element =>
  adapter.createElement(
    tagName,
    parse5Html.NS.HTML,
    Object.entries(attributes).map(([name, value]) => ({ name, value })),
  )
const parse = (html: string) => parseFragment(element("body"), html, { scriptingEnabled: false })
const attribute = (node: Element, name: string): string | undefined => node.attrs.find((attr) => attr.name === name)?.value
export const articleImageSrc = (publicId: string): string => `/blog/images/${publicId}`

function attachments(parent: ParentNode): Element[] {
  return parent.childNodes.flatMap((node) => {
    if (!adapter.isElementNode(node)) return []
    return node.tagName === ATTACHMENT ? [node] : attachments(node)
  })
}

const citedIds = (html: string): number[] => [
  ...new Set(attachmentsOf(html).flatMap(({ gid }) => (gid?.model === ARTICLE_IMAGE ? [gid.id] : []))),
]

async function imagesOf(ids: readonly number[]): Promise<Images> {
  if (ids.length === 0) return new Map()
  const rows = await db()
    .selectFrom("article_images")
    .select(["id", "public_id as publicId", "alt", "width", "height", "content_type as contentType", "byte_size as byteSize"])
    .where("id", "in", ids)
    .execute()
  return new Map(rows.map(({ id, ...image }) => [id, image]))
}
const imageOf = (node: Element, images: Images): Image | undefined => {
  const gid = parseAttachableSgid(attribute(node, "sgid"))
  return gid?.model === ARTICLE_IMAGE ? images.get(gid.id) : undefined
}

/** communication/articles/_body_image : dimensions posées, chargée à la demande, légende facultative. */
function figure({ publicId, alt, width, height }: Image, caption: string | undefined): Element {
  const node = element("figure")
  const image = {
    loading: "lazy",
    decoding: "async",
    class: "bg-mist",
    src: articleImageSrc(publicId),
    ...(alt !== null && { alt }),
    width: String(width),
    height: String(height),
  }
  adapter.appendChild(node, element("img", image))
  if (caption?.trim()) {
    const legend = element("figcaption", { class: "mt-2 text-center text-sm text-mute" })
    adapter.insertText(legend, caption)
    adapter.appendChild(node, legend)
  }
  return node
}

const isGalleryItem = (node: Element): boolean => node.tagName === ATTACHMENT && attribute(node, "presentation") === "gallery"

/** ActionText::AttachmentGallery : un <div> qui ne tient que des images voulues en galerie, deux au moins. */
function gather(parent: ParentNode): void {
  for (const node of parent.childNodes) {
    if (!adapter.isElementNode(node) || node.tagName === ATTACHMENT) continue
    const items = node.childNodes.filter((child) => adapter.isElementNode(child))
    const isGallery =
      node.tagName === "div" &&
      items.length > 1 &&
      node.childNodes.every((child) => (adapter.isTextNode(child) ? /^[\n ]*$/.test(child.value) : items.includes(child as Element))) &&
      items.every(isGalleryItem)
    if (!isGallery) gather(node)
    else {
      node.attrs = [{ name: "class", value: `attachment-gallery attachment-gallery--${items.length}` }]
      node.childNodes = items
    }
  }
}

/**
 * Le texte d'un article prêt à lire, assaini de nouveau à l'affichage. L'identifiant signé d'une image reste sur le serveur : le
 * lecteur n'en a pas l'usage.
 */
export async function renderedArticleBody(canonical: string | null): Promise<string | null> {
  if (canonical === null) return null
  const ids = citedIds(canonical)
  const images = await imagesOf(ids)
  const signedGlobalIdKey = keys().generateKey("signed_global_ids")
  const fragment = parse(RichTextSanitizer.call(canonical, { imageIds: new Set(ids), signedGlobalIdKey }))
  gather(fragment)
  for (const node of attachments(fragment)) {
    const image = imageOf(node, images)
    if (image) adapter.appendChild(node, figure(image, attribute(node, "caption")))
    else adapter.insertText(node, MISSING)
    node.attrs = []
  }
  return serialize(fragment)
}

/** ActionText::TrixAttachment::ATTRIBUTE_TYPES. */
const INTEGERS = new Set(["filesize", "width", "height"])
const typecast = (key: string, value: string): string | number | boolean | null => {
  if (key === "previewable") return value === "true"
  if (!INTEGERS.has(key)) return value
  if (/^\d+$/.test(value)) return Number(value)
  return key === "filesize" ? value : null
}

/**
 * ActionText::Content.new(html).to_trix_html : le texte enregistré (images par sgid), ou celui que Trix vient d'envoyer, au format
 * que Trix charge. Chaque image y porte son adresse et ses dimensions.
 */
export async function trixHtml(html: string): Promise<string> {
  const canonical = canonicalHtml(html)
  const images = await imagesOf(citedIds(canonical))
  const fragment = parse(canonical)
  for (const node of attachments(fragment)) {
    const image = imageOf(node, images)
    const known: Partial<Record<string, string | number>> = image
      ? {
          contentType: image.contentType,
          url: articleImageSrc(image.publicId),
          filesize: image.byteSize,
          width: image.width,
          height: image.height,
        }
      : {}
    const described = TRIX_KEYS.flatMap(([name, key]) => {
      const value = attribute(node, name)
      const drawn = known[key] ?? (value === undefined ? undefined : typecast(key, value))
      return drawn === undefined ? [] : [[key, drawn] as const]
    })
    const composed = COMPOSED_KEYS.flatMap((key) => {
      const value = attribute(node, key)
      return value === undefined ? [] : [[key, value] as const]
    })
    const figure = element("figure", {
      "data-trix-attachment": JSON.stringify(Object.fromEntries(described)),
      ...(composed.length > 0 && { "data-trix-attributes": JSON.stringify(Object.fromEntries(composed)) }),
    })
    if (!node.parentNode) throw new Error("pièce jointe hors du texte")
    adapter.insertBefore(node.parentNode, figure, node)
    adapter.detachNode(node)
  }
  return serialize(fragment)
}
