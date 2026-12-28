import { strip } from "@lnclass/domain/shared/natural-key"
import { type DefaultTreeAdapterTypes, defaultTreeAdapter, html as parse5Html, parseFragment, serialize } from "parse5"
import { type GlobalId, parseAttachableSgid } from "#server/infrastructure/shared/global-id.ts"
import { actionTextHtml } from "#server/infrastructure/shared/rich-text-sanitizer.ts"

type ParentNode = DefaultTreeAdapterTypes.ParentNode
type Element = DefaultTreeAdapterTypes.Element

const ATTACHMENT = "action-text-attachment"
const TRIX_ATTACHMENT = "data-trix-attachment"
/** Clé de Trix → attribut d'Action Text, dans l'ordre où Action Text les écrit. */
const ATTRIBUTES = [
  ["sgid", "sgid"],
  ["contentType", "content-type"],
  ["url", "url"],
  ["href", "href"],
  ["filename", "filename"],
  ["filesize", "filesize"],
  ["width", "width"],
  ["height", "height"],
  ["previewable", "previewable"],
  ["presentation", "presentation"],
  ["caption", "caption"],
  ["content", "content"],
] as const

const parse = (html: string) =>
  parseFragment(defaultTreeAdapter.createElement("body", parse5Html.NS.HTML, []), html, { scriptingEnabled: false })
const attribute = (node: Element, name: string): string | undefined => node.attrs.find((attr) => attr.name === name)?.value

function* elements(parent: ParentNode): Generator<Element> {
  for (const child of parent.childNodes) {
    if (!defaultTreeAdapter.isElementNode(child)) continue
    yield child
    yield* elements(child)
  }
}

/** Un JSON illisible compte pour vide, comme dans Action Text. */
function jsonAttribute(node: Element, name: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(attribute(node, name) ?? "null")
    return typeof value === "object" && value !== null ? { ...value } : {}
  } catch (error) {
    if (error instanceof SyntaxError) return {}
    throw error
  }
}

/** Les figures de l'éditeur Trix ([data-trix-attachment]) → pièces jointes d'Action Text ; une figure vide disparaît. */
function convertTrixAttachments(html: string): string {
  if (!html.toLowerCase().includes(TRIX_ATTACHMENT)) return html
  const fragment = parse(html)
  for (const node of [...elements(fragment)].filter((element) => attribute(element, TRIX_ATTACHMENT) !== undefined)) {
    const values = { ...jsonAttribute(node, TRIX_ATTACHMENT), ...jsonAttribute(node, "data-trix-attributes") }
    const attrs = ATTRIBUTES.flatMap(([key, name]) => (key in values ? [{ name, value: String(values[key] ?? "") }] : []))
    if (attrs.length > 0 && node.parentNode)
      defaultTreeAdapter.insertBefore(node.parentNode, defaultTreeAdapter.createElement(ATTACHMENT, parse5Html.NS.HTML, attrs), node)
    defaultTreeAdapter.detachNode(node)
  }
  // Le HTML est relu ensuite : un <pre> y perd son premier saut de ligne.
  for (const { tagName, childNodes } of elements(fragment)) {
    const [first] = childNodes
    if (tagName === "pre" && first && defaultTreeAdapter.isTextNode(first) && first.value.startsWith("\n")) first.value = `\n${first.value}`
  }
  return serialize(fragment)
}

/** ActionText::Content.new(html).to_html. */
export const canonicalHtml = (html: string): string => actionTextHtml(convertTrixAttachments(strip(html)))

/** Les pièces jointes du texte, dans son ordre ; gid : null si le sgid est absent ou ne se vérifie pas. Aucune requête. */
export function attachmentsOf(html: string): { sgid: string; gid: GlobalId | null }[] {
  return [...elements(parse(html))]
    .filter((node) => node.tagName === ATTACHMENT)
    .map((node) => {
      const sgid = attribute(node, "sgid") ?? ""
      return { sgid, gid: parseAttachableSgid(sgid) }
    })
}
