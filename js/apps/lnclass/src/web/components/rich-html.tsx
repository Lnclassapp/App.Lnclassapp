import { type ComponentProps, createElement, useEffect, useState } from "react"
import { simpleFormat } from "#i18n/index.ts"
import { hasMarkup, safeHtml } from "#web/lib/editor-markup.ts"
import { serverRequest } from "#web/lib/server-request.ts"

type RenderMath = (html: string) => string
// Chargé à la première formule, puis gardé : la page suivante s'écrit du premier coup.
let ready: RenderMath | null = null

/** Les formules sont écrites par le serveur ; dans le navigateur, KaTeX n'est chargé que s'il reste un `$` à lire. */
function useMath(html: string, enabled: boolean): string {
  const formulas = enabled && html.includes("$")
  const [drawn, setDrawn] = useState<{ source: string; html: string } | null>(null)
  // Vu au rendu, pas dans l'effet : KaTeX peut arriver entre les deux par un autre texte, et celui-ci resterait en `$`.
  const isRaw = formulas && !ready && drawn?.source !== html
  useEffect(() => {
    if (!isRaw) return
    let gone = false
    import("#web/lib/math.ts").then(
      ({ renderMath }) => {
        ready = renderMath
        if (!gone) setDrawn({ source: html, html: renderMath(html) })
      },
      (error: unknown) => console.warn("formules laissées en texte", error),
    )
    return () => {
      gone = true
    }
  }, [isRaw, html])
  if (!formulas) return html
  const server = serverRequest()
  if (server) return server.renderMath(html)
  if (drawn?.source === html) return drawn.html
  return ready ? ready(html) : html
}

type Tag = "div" | "span" | "p" | "section" | "article" | "li" | "label" | "h2" | "h3"
type Common = Omit<ComponentProps<"div">, "children" | "dangerouslySetInnerHTML"> & { as?: Tag }

/** Du HTML déjà nettoyé par le serveur (`sanitize`, Action Text) ; `math` y écrit aussi les formules `$…$` et `$$…$$`. */
export function RichHtml({ html, as = "div", math = false, ...props }: Common & { html: string; math?: boolean }) {
  const content = useMath(html, math)
  return createElement(as, { ...props, suppressHydrationWarning: math, dangerouslySetInnerHTML: { __html: content } })
}

const BLOCKS: ReadonlySet<Tag> = new Set(["div", "section", "article", "li"])
const inlineIn = (as: Tag) => !BLOCKS.has(as)

/** Un texte ordinaire et ses formules (`data-controller="math"`) ; le HTML de l'éditeur y est rendu, nettoyé. */
export const MathText = ({ text, as = "span", ...props }: Common & { text: string }) =>
  text.includes("$") || hasMarkup(text) ? (
    <RichHtml {...props} as={as} html={safeHtml(text, { inline: inlineIn(as) })} math />
  ) : (
    createElement(as, props, text)
  )

/** `simple_format` : les paragraphes d'un texte saisi au clavier, avec ses formules, ou ceux du HTML de l'éditeur. */
export const SimpleFormat = ({ text, as = "div", ...props }: Common & { text: string }) => (
  <RichHtml {...props} as={as} html={hasMarkup(text) ? safeHtml(text, { inline: inlineIn(as) }) : simpleFormat(text)} math />
)
