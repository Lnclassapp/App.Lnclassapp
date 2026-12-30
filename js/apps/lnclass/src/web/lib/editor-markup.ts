import { escapeHtml } from "#i18n/index.ts"

/**
 * Le HTML de l'éditeur dans un énoncé, une proposition ou un indice. Tout est échappé, puis seules les balises ci-dessous sont récrites,
 * sans aucun attribut : rien d'autre ne peut entrer dans la page.
 */

// `<b>`, `<i>` et `<u>` seuls ne disent pas « éditeur » : un texte peut les citer (« a < b », `<script>`).
const EDITOR = /<\/(?:p|div|ul|ol|li|strong|em|sup|sub|h[1-6]|blockquote|span)>|<br\s*\/?>/i
const TAG =
  /<!--[\s\S]*?-->|<(\/?)(p|div|h[1-6]|blockquote|pre|ul|ol|li|br|strong|b|em|i|u|s|del|sub|sup|mark|small|code|span|a)(?=[\s/>])[^<>]*>/gi
const BLOCK = /^(?:p|div|h[1-6]|blockquote|pre|ul|ol|li)$/
const LIST_CLASS: Readonly<Record<string, string>> = { ul: "list-disc pl-5", ol: "list-decimal pl-5" }
// `$$…$$` d'abord : lu comme deux `$…$`, il décalait tous les dollars suivants. Une formule ne traverse pas une balise fermante.
const MATH = /\$\$(?:(?!<\/)[\s\S])+?\$\$|\$(?:(?!<\/)[^$])+\$/gu
// Une formule est mise de côté sous ce repère, le temps des balises et du balisage : un gras peut l'entourer.
const [OPEN, CLOSE] = ["\u0001", "\u0002"]
const SLOT = new RegExp(`${OPEN}(\\d+)${CLOSE}`, "g")
const ENTITY = /&amp;(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z]{2,8});/gi
const NAMED: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

export const hasMarkup = (text: string): boolean => EDITOR.test(text)

/** Sans paragraphes vides, et sans le paragraphe qui entoure seul tout le texte : il tient alors dans une ligne. */
export function unwrapParagraph(text: string): string {
  if (!hasMarkup(text)) return text
  const kept = text.replace(/<p[^<>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>/gi, "").trim()
  const [opening = "", name = ""] = /^<(p|div)(?=[\s>])[^<>]*>/i.exec(kept) ?? []
  const closing = `</${name}>`
  if (!opening || !kept.toLowerCase().endsWith(closing.toLowerCase())) return kept
  const inner = kept.slice(opening.length, -closing.length)
  return /<\/?(?:p|div)(?=[\s/>])/i.test(inner) ? kept : inner
}

/** Il reste des paragraphes ou des listes : le texte demande un bloc. */
export const hasBlocks = (text: string): boolean =>
  hasMarkup(text) && [...unwrapParagraph(text).matchAll(TAG)].some((tag) => BLOCK.test((tag[2] ?? "").toLowerCase()))

/** Le texte sans les balises de l'éditeur : un nom accessible, une option de menu. */
export function plainMarkup(text: string): string {
  if (!hasMarkup(text)) return text
  return text
    .replace(TAG, (_, __, name?: string) => (name && (BLOCK.test(name.toLowerCase()) || name.toLowerCase() === "br") ? " " : ""))
    .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (entity, code: string) => {
      if (!code.startsWith("#")) return NAMED[code] ?? entity
      const point = code[1] === "x" ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1))
      return point <= 0x10ffff ? String.fromCodePoint(point) : entity
    })
    .replace(/\s+/g, " ")
    .trim()
}

/** Les balises admises, toujours refermées. `inline` : dans une ligne, un bouton ou un `<p>`, un bloc devient un `<span class="block">`. */
function rewrite(text: string, inline: boolean): string {
  const open: { name: string; close: string }[] = []
  const ranks: (number | null)[] = []
  let out = ""
  let done = 0
  const write = (chunk: string) => {
    if (chunk.trim() !== "" || !chunk.includes("\n")) out += escapeHtml(chunk).replace(ENTITY, "&$1;")
  }
  for (const tag of text.matchAll(TAG)) {
    write(text.slice(done, tag.index))
    done = tag.index + tag[0].length
    const [, slash, raw] = tag
    if (!raw) continue
    const name = raw.toLowerCase()
    if (name === "br") {
      if (!slash) out += "<br>"
    } else if (slash) {
      const from = open.findLastIndex((entry) => entry.name === name)
      if (from < 0) continue
      for (const entry of open.splice(from).reverse()) {
        out += entry.close
        if (entry.name === "ul" || entry.name === "ol") ranks.pop()
      }
    } else {
      const list = name === "ul" || name === "ol"
      if (list) ranks.push(name === "ol" ? 0 : null)
      if (inline && BLOCK.test(name)) {
        out += list ? '<span class="block pl-2">' : '<span class="block">'
        if (name === "li") {
          const rank = ranks.at(-1)
          if (typeof rank === "number") ranks[ranks.length - 1] = rank + 1
          out += typeof rank === "number" ? `${rank + 1}. ` : "• "
        }
        open.push({ name, close: "</span>" })
      } else {
        out += list ? `<${name} class="${LIST_CLASS[name]}">` : `<${name}>`
        open.push({ name, close: `</${name}>` })
      }
    }
  }
  write(text.slice(done))
  return (
    out +
    open
      .reverse()
      .map(({ close }) => close)
      .join("")
  )
}

/** Du texte ou du HTML d'éditeur, sûr à écrire dans la page ; `$…$` reste à KaTeX. `format` voit le texte échappé, sans les formules. */
export function safeHtml(text: string, { inline, format }: { inline: boolean; format?: (html: string) => string }): string {
  const formulas: string[] = []
  const plain = text
    .replaceAll(OPEN, "")
    .replaceAll(CLOSE, "")
    .replace(MATH, (formula) => `${OPEN}${formulas.push(formula) - 1}${CLOSE}`)
  const markup = hasMarkup(plain)
  const html = markup ? rewrite(unwrapParagraph(plain), inline) : escapeHtml(plain)
  return (format?.(html) ?? html).replace(SLOT, (_, slot: string) => {
    const formula = escapeHtml(formulas[Number(slot)] ?? "")
    return markup ? formula.replace(ENTITY, "&$1;") : formula
  })
}
