const TAG = /<(span|p|br|b|i|u|em|strong|sub|sup|ul|ol|li|div|table|math)(\s[^>]*)?\/?>/i

/** Le contrat ne promet du HTML que pour l'énoncé et la leçon. Ailleurs (proposition, explication) : HTML si une balise connue y est, sinon texte brut. */
export const isHtml = (text: string): boolean => TAG.test(text)

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }

export const toHtml = (text: string): string =>
  isHtml(text) ? text : text.replace(/[&<>"]/g, (character) => ESCAPES[character] ?? character)

/** Le texte lisible d'un énoncé, pour un lecteur d'écran ou une option de menu. KaTeX écrit deux fois la formule : on garde le MathML. */
export function toPlain(html: string): string {
  if (!isHtml(html)) return html
  const body = new DOMParser().parseFromString(html, "text/html").body
  for (const node of body.querySelectorAll(".katex-html, annotation")) node.remove()
  return (body.textContent ?? "").replace(/\s+/g, " ").trim()
}

export const MARKER = "___"

/** Chaque ___ devient un emplacement où React pose un champ, sans couper le HTML de l'énoncé en morceaux mal fermés. */
export function withSlots(html: string): string {
  let blank = 0
  return html.replaceAll(MARKER, () => `<span data-slot="${blank++}"></span>`)
}
