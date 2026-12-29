import { type DefaultTreeAdapterTypes, parse } from "parse5"
import { lineDifferences } from "./diff.ts"

export type Content = {
  title: string
  headings: string[]
  text: string[]
  links: string[]
  fields: string[]
  /** aria-label et alt : lus par un lecteur d'écran, invisibles à l'œil. */
  names: string[]
}
type Node = DefaultTreeAdapterTypes.ChildNode
type Element = DefaultTreeAdapterTypes.Element

const SKIPPED = new Set(["script", "style", "template", "noscript", "svg", "head", "datalist"])
/** Ces balises restent dans la phrase ; toute autre ouvre une nouvelle ligne. */
const INLINE = new Set(["a", "abbr", "b", "code", "em", "i", "mark", "small", "span", "strong", "sub", "sup", "time", "u"])
/** Champs que Rails pose pour lui-même. */
const TECHNICAL_FIELDS = new Set(["authenticity_token", "_method", "utf8", "commit"])

/** Turbo Stream range ce qu'il ajoute à la page dans des <template>, que le navigateur ouvre à l'arrivée. */
export const openStream = (html: string): string =>
  html.replace(/(<turbo-stream\b[^>]*>\s*)<template>([\s\S]*?)<\/template>(\s*<\/turbo-stream>)/g, "$1<div>$2</div>$3")

/** Les messages (toasts) que Rails écrit dans sa réponse au lieu de les laisser dans la session : ui_toast. */
export function toastsOf(html: string): string[] {
  const found: string[] = []
  const visit = (node: Node): void => {
    if ("tagName" in node && attribute(node, "data-controller") === "toast") found.push(clean(lastParagraph(node)))
    else if ("childNodes" in node) node.childNodes.forEach(visit)
  }
  parse(html).childNodes.forEach(visit)
  return found.filter(Boolean)
}
/** Le titre du toast, puis son message. */
const lastParagraph = (element: Element): string => {
  const paragraphs: string[] = []
  const visit = (node: Node): void => {
    if (!("tagName" in node)) return
    if (node.tagName === "p") paragraphs.push(textOf(node))
    else node.childNodes.forEach(visit)
  }
  visit(element)
  return paragraphs.at(-1) ?? ""
}

/** Ce qu'une personne lit et peut toucher dans une page. Les écarts de balises et de classes ne comptent pas. */
export function readContent(html: string): Content {
  const document = parse(html)
  const content: Content = { title: "", headings: [], text: [], links: [], fields: [], names: [] }
  const labels = new Map<string, string>()
  let line = ""
  const endLine = (): void => {
    const text = clean(line)
    if (text) content.text.push(text)
    line = ""
  }
  const visit = (node: Node, label: string): void => {
    if ("value" in node) line += node.value
    if (!("tagName" in node) || (isSkipped(node) && node.tagName !== "head")) return
    if (node.tagName === "head") {
      content.title = clean(node.childNodes.map((child) => ("tagName" in child && child.tagName === "title" ? textOf(child) : "")).join(""))
      return
    }
    const formula = formulaOf(node)
    if (formula !== null) {
      line += ` ${formula} `
      return
    }
    readAttributes(node, content, labels, label)
    const isBlock = !INLINE.has(node.tagName)
    if (isBlock) endLine()
    const inside = node.tagName === "label" ? clean(textOf(node)) : label
    if (node.tagName !== "textarea") for (const child of node.childNodes) visit(child, inside)
    if (isBlock) endLine()
  }
  collectLabels(document.childNodes, labels)
  for (const child of document.childNodes) visit(child, "")
  endLine()
  return content
}

const attribute = (element: Element, name: string): string | undefined => element.attrs.find((attr) => attr.name === name)?.value
/** Le même texte des deux côtés, que la formule soit encore entre $…$ ou déjà dessinée par KaTeX. */
const clean = (text: string): string =>
  text.replace(/\$/g, "").replace(/\s+/g, " ").trim().replace(TOTP_KEY, "‹clé à usage unique›").replace(OWN_ORIGIN, "")
/** Une adresse complète écrite dans la page : chaque application a son port. */
const OWN_ORIGIN = /https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/g
/** Tirée au hasard à chaque affichage de l'enrôlement, sans trace en base. */
const TOTP_KEY = /\b(?:[A-Z2-7]{4} ){7}[A-Z2-7]{4}\b/

const isSkipped = (element: Element): boolean =>
  SKIPPED.has(element.tagName) ||
  attribute(element, "hidden") !== undefined ||
  (element.tagName === "dialog" && attribute(element, "open") === undefined) ||
  isHiddenByClass(attribute(element, "class") ?? "")

/** « hidden » seul ; « hidden md:flex » se voit sur ordinateur. */
const isHiddenByClass = (classes: string): boolean => {
  const names = classes.split(/\s+/)
  return names.includes("hidden") && !names.some((name) => /^(sm|md|lg|xl|2xl|print):(block|flex|grid|inline|table|contents)/.test(name))
}

function formulaOf(element: Element): string | null {
  if (!(attribute(element, "class") ?? "").split(/\s+/).includes("katex")) return null
  const find = (node: Node): string | null => {
    if (!("tagName" in node)) return null
    if (node.tagName === "annotation") return textOf(node)
    for (const child of node.childNodes) {
      const found = find(child)
      if (found !== null) return found
    }
    return null
  }
  return find(element)
}

function textOf(node: Node): string {
  if ("value" in node) return node.value
  if (!("childNodes" in node) || ("tagName" in node && isSkipped(node))) return ""
  const formula = "tagName" in node ? formulaOf(node) : null
  if (formula !== null) return ` ${formula} `
  return node.childNodes.map(textOf).join("")
}

function collectLabels(nodes: readonly Node[], labels: Map<string, string>): void {
  for (const node of nodes) {
    if (!("tagName" in node)) continue
    const target = node.tagName === "label" ? attribute(node, "for") : undefined
    if (target) labels.set(target, clean(textOf(node)))
    collectLabels(node.childNodes, labels)
  }
}

function readAttributes(element: Element, content: Content, labels: ReadonlyMap<string, string>, wrapping: string): void {
  const { tagName } = element
  if (/^h[1-6]$/.test(tagName)) content.headings.push(`${tagName} ${clean(textOf(element))}`)
  const name = clean(attribute(element, "aria-label") ?? attribute(element, "alt") ?? "")
  if (name) content.names.push(name)
  const href = attribute(element, "href")
  if (tagName === "a" && href !== undefined) content.links.push(`${clean(textOf(element)) || name} → ${address(href)}`)
  if (!["input", "select", "textarea"].includes(tagName)) return
  const field = fieldName(attribute(element, "name") ?? "")
  const type = tagName === "input" ? (attribute(element, "type") ?? "text") : tagName
  if (type === "submit") {
    content.text.push(clean(attribute(element, "value") ?? ""))
    return
  }
  if (type === "hidden" || TECHNICAL_FIELDS.has(field)) return
  const label = labels.get(attribute(element, "id") ?? "") || wrapping || name || clean(attribute(element, "placeholder") ?? "")
  const value =
    type === "radio" || type === "checkbox" ? "" : (attribute(element, "value") ?? (tagName === "textarea" ? textOf(element).trim() : ""))
  const isRequired = attribute(element, "required") !== undefined
  content.fields.push(
    [label, type, field, isRequired && "requis", attribute(element, "checked") !== undefined && "coché", value && `= ${value}`]
      .filter(Boolean)
      .join(" | "),
  )
}

/** « student[first_name] » → « first_name » : le préfixe est celui du modèle Rails, pas de la saisie. */
const fieldName = (name: string): string => name.replace(/^[^[\]]+\[([^\]]+)\]/, "$1").replace(/\[\]$/, "")

/** Notre propre origine disparaît ; l'empreinte d'un fichier d'assets aussi. */
export const address = (href: string): string =>
  href
    .trim()
    .replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(?=\/|$)/, "")
    .replace(/(localhost%3A)\d+/gi, "$1port") // notre adresse dans un message à partager : chaque application a son port
    .replace(/(\/assets\/.+?)-[0-9A-Za-z_-]{8,}(\.\w+)$/, "$1$2") || "/"

export type Difference = {
  kind: "statut" | "page" | "titre" | "titres" | "texte" | "espaces" | "liens" | "champs" | "lecteur" | "message" | "base" | "octets"
  lines: string[]
}

export function contentDifferences(left: Content, right: Content): Difference[] {
  const text = lineDifferences(left.text, right.text, withoutSpaces)
  const all: Difference[] = [
    { kind: "titre", lines: lineDifferences([left.title], [right.title]) },
    { kind: "titres", lines: lineDifferences(left.headings, right.headings, withoutSpaces).filter(isReal) },
    { kind: "texte", lines: text.filter(isReal) },
    // Rails laisse un blanc entre deux balises, React non : à regarder, sans plus.
    { kind: "espaces", lines: text.filter((line) => !isReal(line)) },
    { kind: "liens", lines: lineDifferences(left.links, right.links, withoutSpaces).filter(isReal) },
    { kind: "champs", lines: lineDifferences(left.fields, right.fields, withoutSpaces).filter(isReal) },
    { kind: "lecteur", lines: lineDifferences(left.names, right.names, withoutSpaces).filter(isReal) },
  ]
  return all.filter((difference) => difference.lines.length > 0)
}
const withoutSpaces = (line: string): string => line.replace(/\s/g, "")
const isReal = (line: string): boolean => !line.startsWith("~")
