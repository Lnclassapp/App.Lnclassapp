import { type RefObject, useEffect, useRef, useState } from "react"

export type CarouselState<T> = {
  track: RefObject<T | null>
  /** Le point allumé. */
  active: number
  /** Des points seulement si la bande défile. */
  overflows: boolean
}

/** `communication--carousel` : les points suivent le défilement ; rien à faire sous deux points (`dots`). */
export function useCarousel<T extends HTMLElement>(dots: number): CarouselState<T> {
  const track = useRef<T>(null)
  const [active, setActive] = useState(0)
  const [overflows, setOverflows] = useState(false)

  useEffect(() => {
    const band = track.current
    if (!band || dots < 2) return
    // La carte active est la plus proche du bord gauche de la bande ; au bout, la dernière.
    const update = () => {
      const left = band.getBoundingClientRect().left
      const distances = [...band.children].map((card) => Math.abs(card.getBoundingClientRect().left - left))
      const isAtEnd = band.scrollLeft + band.clientWidth >= band.scrollWidth - 1
      setActive(isAtEnd ? distances.length - 1 : distances.indexOf(Math.min(...distances)))
    }
    const measure = () => setOverflows(band.scrollWidth > band.clientWidth + 1)
    band.addEventListener("scroll", update, { passive: true })
    window.addEventListener("resize", measure, { passive: true })
    measure()
    update()
    return () => {
      band.removeEventListener("scroll", update)
      window.removeEventListener("resize", measure)
    }
  }, [dots])
  return { track, active, overflows }
}
