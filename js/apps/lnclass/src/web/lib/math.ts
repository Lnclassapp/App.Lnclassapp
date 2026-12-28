import katex from "katex"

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
const FORMULA = /\$\$((?:\\[\s\S]|[^\\$]|\$(?!\$))+?)\$\$|\$((?:\\[\s\S]|[^\\$])+?)\$/g

/** Écrit les formules `$…$` et `$$…$$` d'un HTML déjà sûr, comme `renderMathInElement` dans le navigateur. */
export function renderMath(html: string): string {
  if (!html.includes("$")) return html
  let ignored = 0
  const parts = html.split(PARTS)
  let out = ""
  for (let index = 0; index < parts.length; index += 3) {
    const [text = "", tag = "", name = ""] = parts.slice(index, index + 3)
    out += ignored > 0 ? text : text.replace(FORMULA, formula)
    if (IGNORED.test(name) && !tag.endsWith("/>")) ignored += tag.startsWith("</") ? -1 : 1
    out += tag
  }
  return out
}

function formula(match: string, display: string | undefined, inline: string | undefined): string {
  const source = decode(display ?? inline ?? "")
  try {
    return katex.renderToString(source, { displayMode: display !== undefined, throwOnError: false })
  } catch (error) {
    // `throwOnError: false` ne couvre que les fautes de syntaxe : le texte reste lisible tel quel.
    console.warn("formule illisible", error)
    return match
  }
}
