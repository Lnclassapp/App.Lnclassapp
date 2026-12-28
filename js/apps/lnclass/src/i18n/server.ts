import { escapeHtml } from "./format.ts"
import fr from "./generated/fr.json" with { type: "json" }

export { escapeHtml }

type Node = string | number | boolean | null | readonly Node[] | { readonly [key: string]: Node }
type Value = string | number | null
export type TranslationParams = { readonly count?: number; readonly default?: string; readonly [name: string]: Value | undefined }
/** Une date avec heure (time.formats) ou sans (date.formats, « 2026-12-28 »). */
type Moment = Date | string

const CATALOG = fr as unknown as Node

const isTree = (node: Node | undefined): node is { readonly [key: string]: Node } =>
  typeof node === "object" && node !== null && !Array.isArray(node)

function lookup(key: string): Node | undefined {
  let node: Node | undefined = CATALOG
  for (const part of key.split(".")) {
    if (!isTree(node) || !Object.hasOwn(node, part)) return undefined
    node = node[part]
  }
  return node ?? undefined
}

/** Le français de rails-i18n : « one » de 0 à 2 exclu ; « zero » s'il existe. */
function plural(node: { readonly [key: string]: Node }, count: number, key: string): Node {
  const form = count === 0 && "zero" in node ? "zero" : count >= 0 && count < 2 ? "one" : "other"
  const chosen = node[form] ?? (form === "other" ? undefined : node.other)
  if (chosen === undefined) throw new Error(`traduction ${key} : forme « ${form} » absente`)
  return chosen
}

function interpolate(text: string, params: TranslationParams, key: string): string {
  const values = Object.entries(params).filter(([name, value]) => name !== "default" && value !== undefined)
  if (values.length === 0) return text
  const given = new Map(values)
  const html = /(?:_|\b)html$/.test(key)
  return text.replace(/%%|%\{([\w|]+)\}/g, (match, name: string | undefined) => {
    if (name === undefined) return "%"
    if (!given.has(name)) throw new Error(`traduction ${key} : valeur « ${name} » absente (${match})`)
    const value = String(given.get(name) ?? "")
    return html && name !== "count" ? escapeHtml(value) : value
  })
}

/** Une clé absente lève en local, comme en Rails ; en production elle s'affiche, sans casser la page. */
function missing(key: string): string {
  if (process.env.NODE_ENV === "production") return `Translation missing: fr.${key}`
  throw new Error(`traduction absente : fr.${key}`)
}

/** I18n.t : clé entière (jamais « .clé »), pluriel par `count`. Une clé en « _html » échappe les valeurs reçues. */
export function t(key: string, params: TranslationParams = {}): string {
  const found = lookup(key)
  if (found === undefined) return params.default ?? missing(key)
  const node = isTree(found) && params.count !== undefined ? plural(found, params.count, key) : found
  if (typeof node === "object") throw new Error(`traduction ${key} : texte attendu, liste ou branche trouvée (voir tList, tNode)`)
  return interpolate(String(node), params, key)
}

export const hasTranslation = (key: string): boolean => lookup(key) !== undefined

/** Une liste de textes (t(".points") en Ruby). */
export function tList(key: string): readonly string[] {
  const node = lookup(key)
  if (!Array.isArray(node)) throw new Error(`traduction ${key} : liste attendue`)
  return node.map(String)
}

/** Une branche entière du catalogue, telle quelle. */
export function tNode(key: string): unknown {
  return lookup(key) ?? missing(key)
}

const pad = (value: number, width: number, fill = "0"): string => String(value).padStart(width, fill)
const names = (key: string): readonly Node[] => {
  const node = lookup(`date.${key}`)
  return Array.isArray(node) ? node : []
}
const dayOfYear = (at: Date): number =>
  Math.floor((Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()) - Date.UTC(at.getUTCFullYear(), 0, 1)) / 86_400_000) + 1
const hour12 = (at: Date): number => at.getUTCHours() % 12 || 12
const meridian = (at: Date): string => t(at.getUTCHours() < 12 ? "time.am" : "time.pm")

/** Valeur, largeur et remplissage de chaque directive numérique ; Abidjan est à UTC+0 toute l'année. */
const NUMBERS: Record<string, (at: Date) => [value: number, width: number, fill?: string]> = {
  d: (at) => [at.getUTCDate(), 2],
  e: (at) => [at.getUTCDate(), 2, " "],
  m: (at) => [at.getUTCMonth() + 1, 2],
  Y: (at) => [at.getUTCFullYear(), 1],
  y: (at) => [at.getUTCFullYear() % 100, 2],
  H: (at) => [at.getUTCHours(), 2],
  k: (at) => [at.getUTCHours(), 2, " "],
  I: (at) => [hour12(at), 2],
  l: (at) => [hour12(at), 2, " "],
  M: (at) => [at.getUTCMinutes(), 2],
  S: (at) => [at.getUTCSeconds(), 2],
  L: (at) => [at.getUTCMilliseconds(), 3],
  j: (at) => [dayOfYear(at), 3],
  u: (at) => [at.getUTCDay() || 7, 1],
  w: (at) => [at.getUTCDay(), 1],
  s: (at) => [Math.floor(at.getTime() / 1000), 1],
}
const TEXTS: Record<string, (at: Date) => string> = {
  A: (at) => String(names("day_names")[at.getUTCDay()]),
  a: (at) => String(names("abbr_day_names")[at.getUTCDay()]),
  B: (at) => String(names("month_names")[at.getUTCMonth() + 1]),
  b: (at) => String(names("abbr_month_names")[at.getUTCMonth() + 1]),
  p: (at) => meridian(at).toUpperCase(),
  P: (at) => meridian(at).toLowerCase(),
  Z: () => "GMT",
  z: () => "+0000",
  "%": () => "%",
}

function strftime(at: Date, format: string): string {
  return format.replace(/%([-^0_]?)([a-zA-Z%])/g, (match, option: string, directive: string) => {
    const number = NUMBERS[directive]?.(at)
    if (number) {
      const [value, width, fill] = number
      if (option === "-") return String(value)
      return pad(value, width, option === "_" ? " " : option === "0" ? "0" : fill)
    }
    const text = TEXTS[directive]?.(at)
    if (text === undefined) throw new Error(`format de date non pris en charge : ${match}`)
    return option === "^" ? text.toUpperCase() : text
  })
}

/** I18n.l : format nommé (« short », « due_long »…) ou motif (« %-d %b »). « default » si rien n'est donné. */
export function l(moment: Moment, format = "default"): string {
  const isDate = typeof moment === "string"
  const at = isDate ? new Date(`${moment}T00:00:00.000Z`) : moment
  if (Number.isNaN(at.getTime())) throw new Error("date invalide")
  return strftime(at, format.includes("%") ? format : t(`${isDate ? "date" : "time"}.formats.${format}`))
}
