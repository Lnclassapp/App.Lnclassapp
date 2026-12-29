export type XmlName = { readonly name: string; readonly namespace: string | null }
export type XmlAttribute = XmlName & { readonly value: string }
export type XmlElement = XmlName & {
  readonly attributes: readonly XmlAttribute[]
  /** Les adresses que l'élément déclare (xmlns, xmlns:préfixe). */
  readonly namespaces: readonly string[]
  readonly children: XmlElement[]
}
export type XmlDocument = { readonly root: XmlElement; readonly hasInstructions: boolean }

/** Document mal formé, ou au-delà de ce que ce lecteur admet. */
export class XmlSyntaxError extends Error {}

const START =
  ":A-Z_a-z\\u{C0}-\\u{D6}\\u{D8}-\\u{F6}\\u{F8}-\\u{2FF}\\u{370}-\\u{37D}\\u{37F}-\\u{1FFF}\\u{200C}\\u{200D}\\u{2070}-\\u{218F}\\u{2C00}-\\u{2FEF}\\u{3001}-\\u{D7FF}\\u{F900}-\\u{FDCF}\\u{FDF0}-\\u{FFFD}\\u{10000}-\\u{EFFFF}"
const NAME = `[${START}][${START}\\-.0-9\\u{B7}\\u{300}-\\u{36F}\\u{203F}\\u{2040}]*`
const token = (pattern: string): RegExp => new RegExp(pattern, "uy")
const SPACE = token("[ \\t\\n]*")
const TAG = token(`<(${NAME})`)
const ATTRIBUTE = token(`[ \\t\\n]+(${NAME})[ \\t\\n]*=[ \\t\\n]*(?:"([^"<]*)"|'([^'<]*)')`)
const TAG_END = token("[ \\t\\n]*(/?)>")
const CLOSING_TAG = token(`</(${NAME})[ \\t\\n]*>`)
const TEXT = token("[^<]+")
const COMMENT = token("<!--((?:(?!--)[^])*)-->")
const CDATA = token("<!\\[CDATA\\[(?:(?!\\]\\]>)[^])*\\]\\]>")
const INSTRUCTION = token(`<\\?(${NAME})(?:[ \\t\\n](?:(?!\\?>)[^])*)?\\?>`)
const DECLARATION =
  /^<\?xml[ \t\n]+version[ \t\n]*=[ \t\n]*(?:"1\.[0-9]+"|'1\.[0-9]+')(?:[ \t\n]+encoding[ \t\n]*=[ \t\n]*(?:"[A-Za-z][\w.-]*"|'[A-Za-z][\w.-]*'))?(?:[ \t\n]+standalone[ \t\n]*=[ \t\n]*(?:"(?:yes|no)"|'(?:yes|no)'))?[ \t\n]*\?>/
const FORBIDDEN = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/u
const REFERENCE = /&(?:(amp|lt|gt|quot|apos)|#([0-9]+)|#x([0-9A-Fa-f]+));|&/g
const PREDEFINED: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }
const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace"
/** La limite de libxml2. */
const MAX_DEPTH = 257
/** Espaces de noms en vigueur à la fois : un dessin en a une dizaine, et chaque élément qui en déclare recopie la table. */
const MAX_NAMESPACES = 64

/**
 * Lecteur XML 1.0 strict : aucune récupération d'erreur, aucune DTD, aucune entité hors des cinq prédéfinies, rien n'est
 * chargé. Le texte n'est pas rendu : seuls comptent éléments, attributs et espaces de noms.
 */
export function parseXml(source: string): XmlDocument {
  if (FORBIDDEN.test(source)) throw new XmlSyntaxError("caractère interdit")
  const text = source.replace(/\r\n?/g, "\n")
  const document: { root: XmlElement | null; hasInstructions: boolean } = { root: null, hasInstructions: false }
  const open: { element: XmlElement; tag: string; scope: Scope }[] = []
  let at = DECLARATION.exec(text)?.[0].length ?? 0
  const read = (pattern: RegExp): RegExpExecArray | null => {
    pattern.lastIndex = at
    const match = pattern.exec(text)
    if (match) at = pattern.lastIndex
    return match
  }

  while (at < text.length) {
    const parent = open.at(-1)
    if (!parent && read(SPACE)?.[0]) continue
    const content = parent && read(TEXT)
    if (content) {
      decode(content[0])
      if (content[0].includes("]]>")) throw new XmlSyntaxError("]]> dans un texte")
      continue
    }
    if (read(COMMENT) || (parent && read(CDATA))) continue
    const instruction = read(INSTRUCTION)
    if (instruction) {
      if (/^xml$/i.test(instruction[1] ?? "")) throw new XmlSyntaxError("déclaration XML mal placée")
      document.hasInstructions = true
      continue
    }
    const closing = parent && read(CLOSING_TAG)
    if (closing) {
      if (closing[1] !== parent.tag) throw new XmlSyntaxError("balise fermante inattendue")
      open.pop()
      continue
    }
    const opening = read(TAG)
    const tag = opening?.[1]
    if (tag === undefined || (!parent && document.root)) throw new XmlSyntaxError("balise inattendue")
    if (open.length >= MAX_DEPTH) throw new XmlSyntaxError("trop de niveaux")

    const attributes = new Map<string, string>()
    for (let match = read(ATTRIBUTE); match; match = read(ATTRIBUTE)) {
      const name = match[1] ?? ""
      if (attributes.has(name)) throw new XmlSyntaxError("attribut répété")
      attributes.set(name, decode((match[2] ?? match[3] ?? "").replace(/[\t\n]/g, " ")))
    }
    const end = read(TAG_END)
    if (!end) throw new XmlSyntaxError("balise mal formée")

    const { element, scope } = build(tag, attributes, parent?.scope ?? new Map([["xml", XML_NAMESPACE]]))
    if (parent) parent.element.children.push(element)
    else document.root = element
    if (end[1] !== "/") open.push({ element, tag, scope })
  }
  const { root, hasInstructions } = document
  if (!root || open.length > 0) throw new XmlSyntaxError("document incomplet")
  return { root, hasInstructions }
}

/** Préfixe → adresse ; le préfixe vide porte l'espace de noms par défaut. */
type Scope = ReadonlyMap<string, string>

function build(tag: string, attributes: ReadonlyMap<string, string>, outer: Scope): { element: XmlElement; scope: Scope } {
  const own: [string, string][] = []
  const declared: [string, string][] = []
  for (const [name, value] of attributes) {
    const prefix = name === "xmlns" ? "" : name.startsWith("xmlns:") ? name.slice(6) : null
    if (prefix === null) own.push([name, value])
    else declared.push([prefix, value])
  }
  const scope = declared.length === 0 ? outer : new Map([...outer, ...declared])
  if (scope.size > MAX_NAMESPACES) throw new XmlSyntaxError("trop d'espaces de noms")
  const element = {
    ...resolve(tag, scope, scope.get("") || null),
    attributes: own.map(([name, value]) => ({ ...resolve(name, scope, null), value })),
    namespaces: declared.map(([, address]) => address),
    children: [],
  }
  return { element, scope }
}

/** Le nom local et son espace. Sous un préfixe non déclaré, le nom reste entier (« x:script »), comme dans libxml2. */
function resolve(qualified: string, scope: Scope, unprefixed: string | null): XmlName {
  const colon = qualified.indexOf(":")
  if (colon < 0) return { name: qualified, namespace: unprefixed }
  const namespace = scope.get(qualified.slice(0, colon))
  return colon > 0 && namespace ? { name: qualified.slice(colon + 1), namespace } : { name: qualified, namespace: null }
}

const decode = (text: string): string =>
  text.replace(REFERENCE, (_, name?: string, decimal?: string, hexadecimal?: string) => {
    if (name !== undefined) return PREDEFINED[name] ?? ""
    const code = Number.parseInt(decimal ?? hexadecimal ?? "", decimal ? 10 : 16)
    if (!(code <= 0x10ffff) || FORBIDDEN.test(String.fromCodePoint(code))) throw new XmlSyntaxError("référence invalide")
    return String.fromCodePoint(code)
  })
