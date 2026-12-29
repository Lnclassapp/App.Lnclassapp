import { Illustration, type Shape } from "@lnclass/domain/communication/entities/illustration"
import type { Drawing, DrawingReaderPort } from "@lnclass/domain/communication/ports/drawing-reader-port"
import { type Failure, failure, type Result, success } from "@lnclass/domain/shared/result"
import { parseXml, type XmlDocument, type XmlElement, XmlSyntaxError } from "./xml-document.ts"

const SVG_NAMESPACE = "http://www.w3.org/2000/svg"
/** Un encodage déclaré autre qu'UTF-8 (UTF-7…) pourrait cacher des balises à l'examen du texte : un tel fichier est refusé. */
const FOREIGN_ENCODING = /^<\?xml[^>]*?\bencoding[ \t\r\n]*=[ \t\r\n]*["'](?!utf-8["'])/i
/**
 * Avant toute analyse : une déclaration de DTD (<!DOCTYPE, <!ENTITY…) ou une entité autre que les 5 prédéfinies ou un
 * caractère. Ni « billion laughs », ni entité externe (XXE) n'atteint l'analyseur.
 */
const RAW_UNSAFE = /<![A-Za-z]|&(?!(?:amp|lt|gt|quot|apos|#[0-9]+|#x[0-9A-Fa-f]+);)[^ \t\r\n\f\v&;<>"'#]+;/
/**
 * Refusés quels que soient leur espace de noms et leur casse (un html:script s'exécute dans un document XML), avec toute
 * animation. ADR-0081 §4.3, plus ce qui exécute (handler, listener) ou embarque un document (embed, object, frame).
 */
const UNSAFE_ELEMENTS = new Set("script foreignobject style iframe image use a set handler listener embed object frame frameset".split(" "))
/** Cherchés dans toute valeur, une fois défaits les échappements CSS et retirés barres obliques, espaces et invisibles. */
const UNSAFE_VALUES = ["url(", "javascript:", "vbscript:"]
const CSS_ESCAPE = /\\([0-9A-Fa-f]{1,6})[ \t\r\n\f]?/g
const INVISIBLE = /[\\\p{White_Space}\p{Cc}\p{Cf}]/gu

const TOO_MUCH = Symbol("trop de formes ou de niveaux")

/**
 * Lit un SVG de l'équipe. Le fichier n'atteint jamais la page : seules les formes de la liste blanche sortent d'ici, attribut
 * par attribut. Les dessins sont rendus chez des élèves mineurs, et un compte de l'équipe peut être compromis : au moindre
 * doute, le fichier entier est refusé.
 */
export class DrawingReader implements DrawingReaderPort {
  async read({ bytes }: { bytes: Uint8Array }): Promise<Result<Drawing>> {
    const text = utf8(bytes)
    if (text === null || FOREIGN_ENCODING.test(text)) return refused("not_svg")
    if (RAW_UNSAFE.test(text)) return refused("unsafe")

    const document = parse(text)
    if (!document || !isSvg(document.root)) return refused("not_svg")
    // Tout le document est examiné, ce que la reconstruction ignorera compris (defs, métadonnées, éléments d'éditeur).
    if (document.hasInstructions || isUnsafe(document.root)) return refused("unsafe")
    return draw(document.root)
  }
}

const refused = (reason: "unsafe" | "not_svg" | "empty"): Failure => failure("invalid", { file: [reason] })

function utf8(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch (error) {
    if (error instanceof TypeError) return null
    throw error
  }
}

function parse(text: string): XmlDocument | null {
  try {
    return parseXml(text)
  } catch (error) {
    if (error instanceof XmlSyntaxError) return null
    throw error
  }
}

/** L'espace SVG, ou aucun. */
const isSvg = ({ name, namespace }: XmlElement): boolean => name === "svg" && (namespace === null || namespace === SVG_NAMESPACE)

const isUnsafe = (element: XmlElement): boolean =>
  isUnsafeElement(element.name) ||
  element.attributes.some(({ name, value }) => isUnsafeAttribute(name) || isUnsafeValue(value)) ||
  element.namespaces.some(isUnsafeValue) ||
  element.children.some(isUnsafe)

function isUnsafeElement(qualified: string): boolean {
  const name = local(qualified)
  return UNSAFE_ELEMENTS.has(name) || name.startsWith("animate")
}

function isUnsafeAttribute(qualified: string): boolean {
  const name = local(qualified)
  return name.startsWith("on") || name === "href" || name === "src"
}

/** Sous un préfixe non déclaré, le nom est entier (« x:script ») : seul ce qui suit le dernier « : » est comparé. */
const local = (name: string): string =>
  name
    .toLowerCase()
    .replace(/(?<!:):+$/, "")
    .split(":")
    .at(-1) ?? ""

/** \75 rl( se lit url( en CSS : un échappement est rendu à son caractère ASCII (au-delà, à un caractère de contrôle, retiré). */
function isUnsafeValue(value: string): boolean {
  const plain = value
    .replace(CSS_ESCAPE, (_, code: string) => String.fromCharCode(Math.min(Number.parseInt(code, 16), 0x7f)))
    .replace(INVISIBLE, "")
    .toLowerCase()
  return UNSAFE_VALUES.some((unsafe) => plain.includes(unsafe))
}

/** Une viewBox valide et au moins une forme gardée, ou « empty » ; trop de formes ou trop de niveaux : « unsafe ». */
function draw(root: XmlElement): Result<Drawing> {
  const kept = reconstruct(root)
  if (kept === TOO_MUCH) return refused("unsafe")

  const viewBox = root.attributes.find(({ name, namespace }) => name === "viewBox" && namespace === null)?.value ?? ""
  // Ceinture et bretelles : la reconstruction ne produit que des formes conformes, revérifiées ici une à une.
  const shapes = kept.filter((shape) => Illustration.isValidShape(shape, { depth: 1 }))
  return isViewBox(viewBox) && shapes.length > 0 ? success({ viewBox, shapes }) : refused("empty")
}

/** Quatre nombres, une largeur et une hauteur positives et finies. */
const isViewBox = (viewBox: string): boolean =>
  Illustration.VIEW_BOX.test(viewBox) &&
  viewBox
    .split(/[\s,]+/)
    .filter((part) => part !== "")
    .slice(-2)
    .every((part) => Number(part) > 0 && Number.isFinite(Number(part)))

/**
 * Les formes permises de l'espace de noms de la racine, avec leurs seuls attributs géométriques sans espace de noms et
 * conformes ; des enfants pour « g » seulement. Le reste est ignoré, contenu compris ; un groupe sans forme disparaît.
 */
function reconstruct(root: XmlElement): Shape[] | typeof TOO_MUCH {
  let count = 0
  const shapesOf = (parent: XmlElement, depth: number): Shape[] | typeof TOO_MUCH => {
    const shapes: Shape[] = []
    for (const node of parent.children) {
      if (node.namespace !== root.namespace || !Illustration.ELEMENTS.includes(node.name)) continue
      if (depth > Illustration.MAX_DEPTH || ++count > Illustration.MAX_SHAPES) return TOO_MUCH
      const children = node.name === "g" ? shapesOf(node, depth + 1) : []
      if (children === TOO_MUCH) return TOO_MUCH
      if (node.name === "g" && children.length === 0) continue
      shapes.push({ name: node.name, attributes: geometry(node), children })
    }
    return shapes
  }
  return shapesOf(root, 1)
}

function geometry({ name: element, attributes }: XmlElement): Record<string, string> {
  const allowed = Illustration.ATTRIBUTES[element] ?? []
  return Object.fromEntries(
    attributes
      .filter(({ name, namespace, value }) => namespace === null && allowed.includes(name) && Illustration.isValidValue(name, value))
      .map(({ name, value }) => [name, value]),
  )
}
