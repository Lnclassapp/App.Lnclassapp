import { defaultTreeAdapter, parseFragment } from "parse5"

type Node = ReturnType<typeof defaultTreeAdapter.createDocumentFragment>["childNodes"][number]

/** CGI.unescapeHTML(strip_tags(…)) : le texte d'un énoncé écrit en HTML ; un script et un formulaire partent avec leur contenu. */
export const plainText = (html: string): string => parseFragment(html).childNodes.map(textOf).join("")

function textOf(node: Node): string {
  if (defaultTreeAdapter.isTextNode(node)) return node.value
  if (!defaultTreeAdapter.isElementNode(node) || node.tagName === "script" || node.tagName === "form") return ""
  return node.childNodes.map(textOf).join("")
}
