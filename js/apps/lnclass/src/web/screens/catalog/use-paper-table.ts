import { type RefObject, useEffect, useRef } from "react"

const STACKED = "ps-paper-table--stacked"
const STATEMENT_MIN_EM = 10

/**
 * Le contrôleur `catalog--paper-table` : le tableau de QCM garde ses colonnes, ou s'empile s'il ne tient pas. La mesure se fait toujours sans
 * la classe : la poser ou l'ôter ne renverse pas la décision suivante.
 */
export function usePaperTable(): RefObject<HTMLTableElement | null> {
  const ref = useRef<HTMLTableElement>(null)
  useEffect(() => {
    const table = ref.current
    const frame = table?.parentElement
    if (!table || !frame) return
    let scheduled = 0
    // Une mesure par image : une classe posée pendant le rappel de ResizeObserver relancerait la boucle.
    const schedule = () => {
      scheduled ||= requestAnimationFrame(() => {
        scheduled = 0
        fit(table, frame)
      })
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(table)
    observer.observe(frame)
    let gone = false
    // Les polices de KaTeX changent la largeur des formules : une mesure de plus quand elles sont là.
    document.fonts?.ready.then(() => {
      if (!gone) schedule()
    })
    fit(table, frame)
    return () => {
      gone = true
      observer.disconnect()
      cancelAnimationFrame(scheduled)
    }
  }, [])
  return ref
}

function fit(table: HTMLTableElement, frame: HTMLElement) {
  table.classList.remove(STACKED)
  // Sous 480 px, le CSS empile déjà le tableau (display: block) : rien à mesurer.
  if (getComputedStyle(table).display !== "table") return
  const style = getComputedStyle(frame)
  const room = frame.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight)
  const statement = table.querySelector<HTMLElement>("tbody td")
  const em = Number.parseFloat(getComputedStyle(table).fontSize)
  const squeezed = statement !== null && statement.offsetWidth < STATEMENT_MIN_EM * em
  table.classList.toggle(STACKED, table.offsetWidth > room + 1 || squeezed)
}
