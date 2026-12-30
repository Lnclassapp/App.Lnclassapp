import { type RefObject, useEffect, useRef } from "react"

/**
 * Amène la fin de la discussion à l'écran, une fois par page lue (`model`). Dans la fenêtre d'une salle encore fermée,
 * l'élément n'a pas de boîte : on attend qu'il en ait une.
 */
export function useScrollEnd(model: object): RefObject<HTMLDivElement | null> {
  const end = useRef<HTMLDivElement>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: une page relue ramène au dernier message
  useEffect(() => {
    const element = end.current
    if (!element) return
    let frame = 0
    const isRendered = () => element.getClientRects().length > 0
    const scroll = () => {
      frame = requestAnimationFrame(() => element.scrollIntoView({ block: "end", behavior: "instant" }))
    }
    if (isRendered()) {
      scroll()
      return () => cancelAnimationFrame(frame)
    }
    const observer = new IntersectionObserver(() => {
      if (!isRendered()) return
      observer.disconnect()
      scroll()
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [model])
  return end
}
