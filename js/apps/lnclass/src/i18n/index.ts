import { createElement, Fragment, type ReactNode } from "react"
import { escapeHtml } from "./format.ts"
import { pluralKey } from "./plural.ts"

export * from "./dates.ts"
export * from "./format.ts"

export type Messages = { readonly [key: string]: string | readonly unknown[] | Messages }
export type Args = Readonly<Record<string, string | number | null | undefined>>

// Les chemins d'un fichier de textes : une clé oubliée ou mal écrite est une erreur de type.
type Leaves<T> = {
  [K in keyof T & string]: T[K] extends string | readonly unknown[]
    ? K
    : (T[K] extends { other: string } ? K : never) | `${K}.${Leaves<T[K]>}`
}[keyof T & string]
type Scopes<T> = { [K in keyof T & string]: T[K] extends string | readonly unknown[] ? never : K | `${K}.${Scopes<T[K]>}` }[keyof T &
  string]
type At<T, P extends string> = P extends `${infer K}.${infer Rest}`
  ? K extends keyof T
    ? At<T[K], Rest>
    : never
  : P extends keyof T
    ? T[P]
    : never

export type Key<M, S extends string> = `.${Leaves<At<M, S>>}` | Leaves<M>

export interface Translate<M, S extends string> {
  /** `t(".title", { count })` : le texte de Rails. Une clé en `_html` échappe ses valeurs et rend du HTML, pour `RichHtml` ou `t.rich`. */
  (key: Key<M, S>, args?: Args): string
  /** Une clé calculée (`` `.status.${status}` `` quand `status` est un texte libre) : vérifiée à l'exécution seulement. */
  dynamic(key: string, args?: Args): string
  /** Comme `t(key, default: nil)` : null si la clé n'existe pas. */
  maybe(key: string, args?: Args): string | null
  /** Un texte avec des composants à la place de ses `%{…}` ; lit aussi les balises simples d'une clé `_html`. */
  rich(key: Key<M, S>, args: Readonly<Record<string, ReactNode>>): ReactNode
  /** Une clé dont la valeur est une liste ou un groupe. */
  raw<P extends string>(key: P): P extends `.${infer K}` ? At<At<M, S>, K> : At<M, P>
}

export function lookup(messages: Messages, path: string): unknown {
  let node: unknown = messages
  for (const key of path.split(".")) {
    if (typeof node !== "object" || node === null || !Object.hasOwn(node, key)) return undefined
    node = (node as Messages)[key]
  }
  return node
}

/** Le texte d'une clé ; sans `count`, un texte au pluriel est une erreur, comme une valeur `%{…}` oubliée. */
export function translate(messages: Messages, path: string, args: Args = {}): string | null {
  const text = template(messages, path, args["count"])
  if (text === null) return null
  const html = /(\b|_|\.)html$/.test(path)
  return text.replace(/%%|%\{([^}]+)\}/g, (_, name: string | undefined) => {
    if (name === undefined) return "%"
    if (!Object.hasOwn(args, name) || args[name] === undefined) throw new Error(`i18n : valeur « ${name} » absente pour ${path}`)
    const value = String(args[name] ?? "")
    return html ? escapeHtml(value) : value
  })
}

function template(messages: Messages, path: string, count: unknown): string | null {
  const node = lookup(messages, path)
  if (node === undefined || node === null) return null
  if (typeof node === "string") return node
  const plural = typeof count === "number" ? (node as Messages)[pluralKey(count, node as Messages)] : undefined
  if (typeof plural !== "string") throw new Error(`i18n : ${path} n'est pas un texte${count === undefined ? " (count oublié ?)" : ""}`)
  return plural
}

export function scope<M extends Messages, const S extends Scopes<M>>(messages: M, base: S): Translate<M, S> {
  const full = (key: string) => (key.startsWith(".") ? `${base}${key}` : key)
  const required = <T>(value: T | null | undefined, key: string): T => {
    if (value === null || value === undefined) throw new Error(`i18n : texte absent ${full(key)}`)
    return value
  }
  const dynamic = (key: string, args?: Args) => required(translate(messages, full(key), args), key)
  const extras = {
    dynamic,
    maybe: (key: string, args?: Args) => translate(messages, full(key), args),
    rich: (key: string, args: Readonly<Record<string, ReactNode>>) =>
      richText(required(template(messages, full(key), args["count"]), key), args),
    raw: (key: string) => required(lookup(messages, full(key)), key),
  }
  return Object.assign(dynamic, extras) as unknown as Translate<M, S>
}

const PIECES = /%\{([^}]+)\}|<(\/?)([a-z]+\d?)((?:\s+[a-z-]+="[^"]*")*)\s*\/?>/g
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": "\u00a0" }

/** Les seules balises des textes de Rails sont `strong`, `code`, `em` et `br`, avec une classe au plus : pas besoin de HTML brut. */
function richText(text: string, args: Readonly<Record<string, ReactNode>>): ReactNode {
  const stack: { tag: string; className: string | undefined; children: ReactNode[] }[] = [{ tag: "", className: undefined, children: [] }]
  const top = () => stack[stack.length - 1] as (typeof stack)[number]
  const push = (node: ReactNode) => {
    const { children } = top()
    children.push(createElement(Fragment, { key: children.length }, node))
  }
  const words = (raw: string) => raw && push(raw.replace(/&[a-z#0-9]+;/g, (entity) => ENTITIES[entity] ?? entity))
  let last = 0
  for (const match of text.matchAll(PIECES)) {
    words(text.slice(last, match.index))
    last = match.index + match[0].length
    const [, name, closing, tag = "", attributes = ""] = match
    if (name !== undefined) {
      if (!Object.hasOwn(args, name)) throw new Error(`i18n : valeur « ${name} » absente`)
      push(args[name])
    } else if (closing) {
      const { className, children } = stack.length > 1 ? (stack.pop() as (typeof stack)[number]) : top()
      push(createElement(tag, { className }, children))
    } else if (tag === "br") push(createElement("br"))
    else stack.push({ tag, className: /class="([^"]*)"/.exec(attributes)?.[1], children: [] })
  }
  words(text.slice(last))
  return createElement(Fragment, null, top().children)
}
