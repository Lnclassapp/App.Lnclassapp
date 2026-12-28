import { escapeHtml } from "#i18n/index.ts"

// `$$…$$` d'abord : lu comme deux `$…$`, il décalait tous les dollars suivants.
const MATH = /\$\$[\s\S]+?\$\$|\$[^$]+\$/gu
// Une formule est mise de côté sous ce repère, le temps du gras et de l'italique : un gras peut l'entourer.
const [OPEN, CLOSE] = ["\u0001", "\u0002"]
const SLOT = new RegExp(`${OPEN}(\\d+)${CLOSE}`, "g")
const WORD = /\[\[[a-z0-9_]{1,40}\|([^[\]|]{1,60})\]\]/gu
// Les blancs de Ruby : l'espace insécable n'en est pas un.
const BOLD = /\*\*(?=[^\t-\r ])([^\n]+?)(?<=[^\t-\r ])\*\*/gu
const ITALIC = /(?<![*\w])\*(?=[^\t-\r *])([^*]+?)(?<=[^\t-\r *])\*(?![*\w])/gu

/**
 * Le balisage d'un texte de fiche ou de sujet (jamais du HTML : il est échappé d'abord) : `**gras**`, `*italique*`, et `[[clé|mot]]` qui
 * ne laisse que son mot. Les formules `$…$` restent à KaTeX : `<RichHtml html={sheetText(…)} math />`.
 */
export function sheetText(text: string | null | undefined): string {
  const formulas: string[] = []
  const plain = (text ?? "")
    .replaceAll(OPEN, "")
    .replaceAll(CLOSE, "")
    .replace(MATH, (formula) => `${OPEN}${formulas.push(formula) - 1}${CLOSE}`)
  return escapeHtml(plain)
    .replace(WORD, "$1")
    .replace(BOLD, "<b>$1</b>")
    .replace(ITALIC, "<i>$1</i>")
    .replace(SLOT, (_, slot: string) => escapeHtml(formulas[Number(slot)] ?? ""))
}
