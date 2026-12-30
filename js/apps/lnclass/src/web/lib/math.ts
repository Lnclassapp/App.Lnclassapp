import katex from "katex"
import { type ServerRequest, serverRequest } from "./server-request.ts"

const ESCAPED: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
  "&nbsp;": " ",
}
const decode = (text: string) => text.replace(/&(?:amp|lt|gt|quot|#39|#x27|nbsp);/g, (entity) => ESCAPED[entity] ?? entity)

const IGNORED = /^(?:script|noscript|style|textarea|pre|code|option)$/i
const PARTS = /(<!--[\s\S]*?-->|<\/?([a-zA-Z][\w-]*)[^>]*>)/
// Une formule sans fin court jusqu'au bout du texte : on ne la cherche alors qu'une fois, pas à chaque `$`.
const DISPLAY = /\$\$((?:\\[\s\S]|[^\\$]|\$(?!\$))+?)(\$\$|\\?$)/y
const INLINE = /\$((?:\\[\s\S]|[^\\$])+?)(\$|\\?$)/y

const LONGEST_FORMULA = 1000
/**
 * Ce qui définit ou rejoue une macro : quelques lignes suffisent alors à occuper le serveur plusieurs secondes.
 * Cherché partout, même après `\\` ou dans `\verb` : refuser un peu trop vaut mieux que relire comme KaTeX.
 */
const FORBIDDEN =
  /\\(?:[a-zA-Z]*@|(?:[egx]?def|let|futurelet|global|long|(?:re)?newcommand|providecommand|tag|expandafter|noexpand|csname|char|show|message|errmessage)(?![a-zA-Z@]))/
/** Une dimension de 100 em ou plus (`\hspace{-9999em}`) sortirait la formule de sa place. */
const OVERSIZED = /:-?\d{3,}(?:\.\d+)?em/
const OPTIONS = { throwOnError: false, trust: false, strict: false, maxExpand: 200, maxSize: 20 } as const

/** Pour une page rendue par le serveur : au-delà, les formules restent en texte et le navigateur les dessine. */
const PAGE_BUDGET = { ms: 500, characters: 4_000_000 }
const spentByPage = new WeakMap<ServerRequest, typeof PAGE_BUDGET>()

/** Écrit les formules `$…$` et `$$…$$` d'un HTML déjà sûr, comme `renderMathInElement` dans le navigateur. */
export function renderMath(html: string): string {
  if (!html.includes("$")) return html
  let ignored = 0
  const parts = html.split(PARTS)
  let out = ""
  for (let index = 0; index < parts.length; index += 3) {
    const [text = "", tag = "", name = ""] = parts.slice(index, index + 3)
    out += ignored > 0 ? text : replaceFormulas(text)
    if (IGNORED.test(name) && !tag.endsWith("/>")) ignored += tag.startsWith("</") ? -1 : 1
    out += tag
  }
  return out
}

function replaceFormulas(text: string): string {
  const unclosed = new Set<RegExp>()
  let out = ""
  let done = 0
  let start = text.indexOf("$")
  while (start >= 0) {
    let next = start + 1
    for (const pattern of [DISPLAY, INLINE]) {
      if (unclosed.has(pattern)) continue
      pattern.lastIndex = start
      const [match, source = "", end] = pattern.exec(text) ?? []
      if (match === undefined) continue
      if (!end?.startsWith("$")) {
        unclosed.add(pattern)
        continue
      }
      next = start + match.length
      out += text.slice(done, start) + formula(match, decode(source), pattern === DISPLAY)
      done = next
      break
    }
    start = text.indexOf("$", next)
  }
  return out + text.slice(done)
}

/** Une formule refusée rend `match`, le texte d'origine : il est déjà échappé. */
function formula(match: string, source: string, displayMode: boolean): string {
  if (source.length > LONGEST_FORMULA || FORBIDDEN.test(source)) return match
  const spent = pageSpending()
  if (spent && (spent.ms > PAGE_BUDGET.ms || spent.characters > PAGE_BUDGET.characters)) return match
  const startedAt = performance.now()
  try {
    const html = katex.renderToString(source, { ...OPTIONS, displayMode })
    if (spent) spent.characters += html.length
    return OVERSIZED.test(html) ? match : html
  } catch (error) {
    // `throwOnError: false` ne couvre que les fautes de syntaxe : le texte reste lisible tel quel.
    console.warn("formule illisible", error)
    return match
  } finally {
    if (spent) spent.ms += performance.now() - startedAt
  }
}

function pageSpending(): typeof PAGE_BUDGET | null {
  const page = serverRequest()
  if (!page) return null
  const spent = spentByPage.get(page) ?? { ms: 0, characters: 0 }
  spentByPage.set(page, spent)
  return spent
}
