import { messageVerifier } from "@lnclass/rails-compat"
import { type DefaultTreeAdapterTypes, defaultTreeAdapter, html as parse5Html, parseFragment } from "parse5"

type Fragment = DefaultTreeAdapterTypes.DocumentFragment
type Element = DefaultTreeAdapterTypes.Element
type ChildNode = DefaultTreeAdapterTypes.ChildNode

/** Les images admises d'un article : leurs id, et la clé de signature des sgid (keyGenerator(…).generateKey("signed_global_ids")). */
export type AllowedImages = { readonly imageIds: ReadonlySet<number>; readonly signedGlobalIdKey: Uint8Array; readonly imageModel?: string }

const ATTACHMENT = "action-text-attachment"
const ATTACHMENT_ATTRIBUTES = new Set(["sgid", "content-type", "width", "height", "caption", "filename", "filesize", "presentation"])
const IMAGE_MODEL = "Orm::ArticleImage"

const words = (text: string): ReadonlySet<string> => new Set(text.trim().split(/\s+/))

// Rails::HTML5::SafeListSanitizer.allowed_tags et allowed_attributes : ce qui reste dans un texte riche. Pas de « style » : aucun CSS.
const TAGS = words(`a abbr acronym address b big blockquote br cite code dd del dfn div dl dt em h1 h2 h3 h4 h5 h6 hr i img ins kbd li
  mark ol p pre samp small span strong sub sup time tt ul var`)
const ATTRIBUTES = words("abbr alt cite class datetime height href lang name src title width xml:lang")
const URI_ATTRIBUTES = new Set(["cite", "href", "src"])
// Loofah écrit ces deux-là avec %20 et %22 (LibxmlWorkarounds), et name sur un lien.
const isRewrittenAttribute = (tag: string, name: string): boolean => name === "href" || name === "src" || (name === "name" && tag === "a")
// biome-ignore lint/suspicious/noControlCharactersInRegex: XML les interdit, libxml2 les retire en réécrivant l'attribut
const FORBIDDEN_IN_XML = /[\u0001-\u0008\u000b\u000c\u000e-\u001f]/g
const rewrite = (value: string): string => value.replace(FORBIDDEN_IN_XML, "").replaceAll(" ", "%20").replaceAll('"', "%22")

// Loofah::HTML5::SafeList::ALLOWED_ELEMENTS_WITH_LIBXML2, les noms qu'un élément HTML peut porter : une balise absente d'ici part
// avec son contenu ; une balise d'ici absente de TAGS est retirée, son contenu reste.
const KNOWN_ELEMENTS = words(`a abbr acronym address altglyph animate animatecolor animatemotion animatetransform annotation annotation-xml
  area article aside audio b bdi bdo big blockquote body br button canvas caption center circle cite clippath code col colgroup command
  cursor datalist dd defs del desc details dfn dir div dl dt ellipse em fegaussianblur feimage fieldset figcaption figure filter font
  font-face font-face-name font-face-src footer foreignobject form g glyph h1 h2 h3 h4 h5 h6 head header hkern hr html i img input ins
  kbd label legend li line lineargradient maction main map mark marker mask math menclose menu merror metadata meter mfenced mfrac mi
  missing-glyph mmultiscripts mn mo mover mpadded mpath mphantom mprescripts mroot mrow ms mspace msqrt mstyle msub msubsup msup mtable
  mtd mtext mtr munder munderover nav none ol optgroup option output p path pattern polygon polyline pre q radialgradient rect s samp
  section select semantics set small span stop strike strong sub summary sup svg switch symbol table tbody td text textarea textpath
  tfoot th thead time title tr tref tspan tt u ul use var video wbr`)

const VOID_ELEMENTS = words("br hr img")

const PROTOCOLS = words(`afs aim callto data ed2k fax ftp gopher http https irc line mailto modem news nntp rsync rtsp sftp sms ssh tag tel
  telnet urn webcal xmpp`)
const DATA_MEDIA_TYPES = new Set(["image/gif", "image/jpeg", "image/png", "text/css", "text/plain"])

// Les bornes de Nokogiri : au-delà, il lève au lieu d'analyser.
const MAX_TREE_DEPTH = 400
const MAX_ATTRIBUTES = 400

// biome-ignore lint/suspicious/noControlCharactersInRegex: ce sont eux qu'un navigateur ignore dans une adresse
const CONTROL_CHARACTERS = /[`\u0000-\u0020\u007f\u0080-\u0101]/g
const PROTOCOL_SEPARATOR = /:|&#0*58|&#x0*3a|(?:%|&#37;)3A/i
const URI_PROTOCOL = new RegExp(`^[a-z][a-z0-9+\\-.]*(?:${PROTOCOL_SEPARATOR.source})`, "i")
const MEDIA_TYPE = /^[a-z0-9!#$%&'*+\-.^_`|~]+\/[a-z0-9!#$%&'*+\-.^_`|~]+$/
// [[:space:]] de Ruby : comme \s, avec U+0085 et sans U+FEFF.
const NOT_BLANK = /[^\t-\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/

const isScalar = (codepoint: number): boolean => codepoint <= 0x10ffff && (codepoint < 0xd800 || codepoint > 0xdfff)

/** Avec ou sans « ; » final : un navigateur lit les deux. */
const decodeNumericReferences = (text: string): string =>
  text.replace(/&#(?:x([0-9a-f]+)|([0-9]+));?/gi, (reference, hexadecimal?: string, decimal?: string) => {
    const digits = (hexadecimal ?? decimal ?? "").replace(/^0+/, "")
    if (digits.length > (hexadecimal ? 6 : 7)) return reference
    const codepoint = digits === "" ? 0 : Number.parseInt(digits, hexadecimal ? 16 : 10)
    return isScalar(codepoint) ? String.fromCodePoint(codepoint) : reference
  })

const NAMED = { apos: "'", quot: '"', amp: "&", lt: "<", gt: ">" } as const
/** CGI.unescapeHTML : une seule passe, le « ; » exigé. */
const unescapeHtml = (text: string): string =>
  text.replace(
    /&(?:(apos|quot|amp|lt|gt)|#x([0-9a-f]+)|#([0-9]+));/gi,
    (reference, name?: string, hexadecimal?: string, decimal?: string) => {
      if (name !== undefined) return name in NAMED ? NAMED[name as keyof typeof NAMED] : reference
      const codepoint = Number.parseInt(hexadecimal ?? decimal ?? "", hexadecimal ? 16 : 10)
      if (isScalar(codepoint)) return String.fromCodePoint(codepoint)
      if (codepoint <= 0xdfff) throw new RangeError("référence de caractère invalide") // Ruby lève aussi : octets UTF-8 invalides
      return reference
    },
  )

/** Le type d'une adresse data: ; null sans virgule, « text/plain » quand il est absent ou mal formé (comme les navigateurs). */
function dataMediaType(uri: string): string | null {
  const comma = uri.indexOf(",")
  if (comma < 0) return null
  const type = uri
    .slice(0, comma)
    .replace(/^data:/, "")
    .replace(/;base64$/, "")
    .split(";", 1)[0]
  return type && MEDIA_TYPE.test(type) ? type : "text/plain"
}

/** Loofah::HTML5::Scrub.allowed_uri? : les références sont décodées avant de retirer les caractères invisibles, comme un navigateur. */
function isAllowedUri(value: string): boolean {
  const uri = unescapeHtml(decodeNumericReferences(value))
    .replace(CONTROL_CHARACTERS, "")
    .replace(/&(?:Tab|NewLine);/g, "")
    .replaceAll("&colon;", ":")
    .replaceAll("&sol;", "/")
    .toLowerCase()
  if (!URI_PROTOCOL.test(uri)) return true
  const protocol = uri.split(PROTOCOL_SEPARATOR, 1)[0] ?? ""
  return PROTOCOLS.has(protocol) && (protocol !== "data" || DATA_MEDIA_TYPES.has(dataMediaType(uri) ?? ""))
}

const escapeText = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("\u00a0", "&nbsp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")

/** Comme Nokogiri, qui échappe aussi « < » et « > » dans les attributs. Il ne reste ni commentaire ni élément à texte brut. */
function serialize({ childNodes }: { readonly childNodes: readonly ChildNode[] }): string {
  return childNodes
    .map((node) => {
      if (defaultTreeAdapter.isTextNode(node)) return escapeText(node.value)
      if (!isElement(node)) return ""
      const attributes = node.attrs.map(({ name, value }) => ` ${name}="${escapeText(value).replaceAll('"', "&quot;")}"`).join("")
      const content = VOID_ELEMENTS.has(node.tagName) ? "" : `${serialize(node)}</${node.tagName}>`
      return `<${node.tagName}${attributes}>${content}`
    })
    .join("")
}

const isElement = (node: ChildNode): node is Element => defaultTreeAdapter.isElementNode(node)

/** Une image de cet article, citée par un sgid signé par l'application ; il désigne une ligne, que l'ensemble admis connaît ou non. */
const allowedImage = ({ imageIds, signedGlobalIdKey, imageModel = IMAGE_MODEL }: AllowedImages) => {
  const verifier = messageVerifier(signedGlobalIdKey, { encoding: "base64url-padded" })
  return (node: Element): boolean => {
    const gid = verifier.verified(node.attrs.find((attribute) => attribute.name === "sgid")?.value, "attachable")
    const [, model, id] = (typeof gid === "string" && /^gid:\/\/[^/]+\/([^/]+)\/(\d+)(?:\?.*)?$/.exec(gid)) || []
    return model === imageModel && imageIds.has(Number(id))
  }
}

function keepSafeAttributes(node: Element): void {
  node.attrs = node.attrs.flatMap(({ name, value }) => {
    if (!ATTRIBUTES.has(name) || !NOT_BLANK.test(value)) return []
    const escaped = isRewrittenAttribute(node.tagName, name) ? rewrite(value) : value
    // Deux filtres se suivent en Ruby : le second relit l'adresse déjà réécrite par le premier.
    if (name === "src" && !NOT_BLANK.test(escaped)) return []
    return URI_ATTRIBUTES.has(name) && !(isAllowedUri(value) && isAllowedUri(escaped)) ? [] : [{ name, value: escaped }]
  })
}

/** Les nœuds qui remplacent node : lui-même, son contenu, ou rien. */
function clean(node: ChildNode, isAllowedImage: ((node: Element) => boolean) | null, depth: number): ChildNode[] {
  if (defaultTreeAdapter.isTextNode(node)) return [node]
  if (!isElement(node)) return []
  if (depth > MAX_TREE_DEPTH) throw new RangeError("HTML trop profond")
  // Un élément svg ou math part toujours avec son contenu : confusion d'espaces de noms (mXSS).
  if (node.namespaceURI !== parse5Html.NS.HTML) return []
  if (isAllowedImage && node.tagName === ATTACHMENT) {
    if (!isAllowedImage(node)) return cleanChildren(node, isAllowedImage, depth)
    node.childNodes = []
    node.attrs = node.attrs.filter((attribute) => ATTACHMENT_ATTRIBUTES.has(attribute.name))
    return [node]
  }
  if (!KNOWN_ELEMENTS.has(node.tagName)) return []
  const children = cleanChildren(node, isAllowedImage, depth)
  // Mode article : pas d'image hors pièce jointe, et un seul h1 par page.
  if (!TAGS.has(node.tagName) || (isAllowedImage && node.tagName === "img")) return children
  if (isAllowedImage && node.tagName === "h1") node.tagName = node.nodeName = "h2"
  node.childNodes = children
  keepSafeAttributes(node)
  return [node]
}

const cleanChildren = (node: Element, isAllowedImage: ((node: Element) => boolean) | null, depth: number): ChildNode[] =>
  node.childNodes.flatMap((child) => clean(child, isAllowedImage, depth + 1))

function parse(html: string): Fragment {
  const fragment = parseFragment(defaultTreeAdapter.createElement("body", parse5Html.NS.HTML, []), html.replace(/^\ufeff/, ""), {
    scriptingEnabled: false,
  })
  const check = (nodes: readonly ChildNode[]): void => {
    for (const node of nodes) {
      if (!isElement(node)) continue
      if (node.attrs.length > MAX_ATTRIBUTES) throw new RangeError("trop d'attributs")
      check(node.childNodes)
    }
  }
  check(fragment.childNodes)
  return fragment
}

function sanitize(html: string, images?: AllowedImages): string
function sanitize(html: string | null, images?: AllowedImages): string | null
function sanitize(html: string | null, images?: AllowedImages): string | null {
  if (html === null) return null
  const fragment = parse(html)
  const isAllowedImage = images ? allowedImage(images) : null
  fragment.childNodes = fragment.childNodes.flatMap((node) => clean(node, isAllowedImage, 1))
  return serialize(fragment)
}

/**
 * Assainit tout HTML écrit dans un contenu riche, comme Loofah (:prune) puis la liste blanche de Rails. Sans images : les cours et les
 * imports n'admettent aucune pièce jointe. Seul l'adaptateur des articles donne images (ADR-0074 §4.5).
 */
export const RichTextSanitizer = { call: sanitize }

const isGalleryItem = (node: ChildNode): boolean =>
  isElement(node) && node.tagName === ATTACHMENT && node.attrs.some(({ name, value }) => name === "presentation" && value === "gallery")

/** Le corps tel qu'Action Text l'écrit et le relit (ActionText::Content) : pièces jointes vidées, galerie sans attributs. */
export function actionTextHtml(html: string): string {
  // (?<!…) : sans lui, chaque blanc d'une longue suite relance la recherche, et 100 000 espaces bloquent le serveur dix secondes.
  const fragment = parse(html.replace(/^[\0\t-\r ]+|(?<![\0\t-\r ])[\0\t-\r ]+$/g, ""))
  const canonicalize = (nodes: readonly ChildNode[]): void => {
    for (const node of nodes) {
      if (!isElement(node)) continue
      if (node.tagName === ATTACHMENT) node.childNodes = []
      canonicalize(node.childNodes)
      const elements = node.childNodes.filter(isElement)
      const onlyItems = node.childNodes.every((child) =>
        defaultTreeAdapter.isTextNode(child) ? /^[\n ]*$/.test(child.value) : isGalleryItem(child),
      )
      if (node.tagName === "div" && elements.length > 1 && onlyItems) node.attrs = []
    }
  }
  canonicalize(fragment.childNodes)
  return serialize(fragment)
}
