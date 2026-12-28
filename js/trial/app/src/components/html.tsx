// Le HTML du serveur, formules comprises : seulement la feuille et les polices de KaTeX, jamais son JavaScript.
import "../../.generated/katex.css"
import { type JSX, memo, type ReactNode, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { toHtml, withSlots } from "../lib/rich-text.ts"

type HtmlProps = { html: string; as?: "div" | "span"; className?: string }

export const Html = memo(function Html({ html, as: Tag = "div", className }: HtmlProps): JSX.Element {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML assaini et rendu par notre serveur (contrat) ; le texte brut est échappé par toHtml
  return <Tag className={className} dangerouslySetInnerHTML={{ __html: toHtml(html) }} />
})

/** L'énoncé avec un champ à la place de chaque ___. */
export function HtmlWithSlots({
  html,
  className,
  renderSlot,
}: {
  html: string
  className: string
  renderSlot: (blank: number) => ReactNode
}) {
  const root = useRef<HTMLDivElement>(null)
  const [slots, setSlots] = useState<Element[]>([])
  const filled = withSlots(toHtml(html))
  // biome-ignore lint/correctness/useExhaustiveDependencies: les emplacements ne changent qu'avec le HTML
  useLayoutEffect(() => setSlots([...(root.current?.querySelectorAll("[data-slot]") ?? [])]), [filled])
  return (
    <div ref={root}>
      <Html html={filled} className={className} />
      {slots.map((slot, blank) => createPortal(renderSlot(blank), slot, `slot-${blank}`))}
    </div>
  )
}
