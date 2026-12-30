// Deux gestes joués par la page sur un vrai exercice. Ce n'est pas un doigt : on mesure le dessin de l'app, pas l'écran tactile.
import { type FrameSample, recordFrames } from "./frames.ts"

const GESTURE_MS = 4_000

/** Le geste n'a rien bougé : ses images ne prouveraient rien. */
export class NothingMoved extends Error {}

/** Aller puis retour, sans à-coup aux deux bouts. */
export const thereAndBack = (progress: number): number => (1 - Math.cos(progress * 2 * Math.PI)) / 2

export async function measureScroll(sheet: HTMLElement, duration = GESTURE_MS): Promise<FrameSample> {
  const top = sheet.getBoundingClientRect().top + scrollY
  const length = Math.max(0, sheet.offsetHeight - innerHeight)
  let furthest = 0
  const sample = await recordFrames("scroll", duration, (progress) => {
    scrollTo({ top: top + length * thereAndBack(progress), behavior: "instant" })
    furthest = Math.max(furthest, scrollY - top)
  })
  if (furthest < innerHeight) throw new NothingMoved("la page n'a pas défilé")
  return sample
}

const HANDLE = "[data-figure-state='ready'] [data-point]"

export async function measureDrag(sheet: HTMLElement, duration = GESTURE_MS): Promise<FrameSample> {
  const handle = sheet.querySelector(HANDLE)
  const svg = handle?.closest("svg")
  if (!handle || !svg) throw new NothingMoved("aucun point à déplacer")
  handle.scrollIntoView({ block: "center", behavior: "instant" })

  // geometry.js capture le pointeur ; le navigateur le refuse à un pointeur fabriqué. Le reste passe par son vrai code.
  svg.setPointerCapture = () => undefined
  const box = handle.getBoundingClientRect()
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const at = (type: string, x: number, y: number) =>
    new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: "touch", isPrimary: true, clientX: x, clientY: y })
  // geometry.js redessine la poignée à chaque pas : on la relit au lieu de garder la première.
  const position = () => {
    const now = svg.querySelector(`[data-point="${CSS.escape(handle.getAttribute("data-point") ?? "")}"]`)
    return Number(now?.getAttribute("cy"))
  }

  let [low, high] = [position(), position()]
  handle.dispatchEvent(at("pointerdown", start.x, start.y))
  try {
    const sample = await recordFrames("drag", duration, (progress) => {
      const swing = Math.sin(progress * 6 * Math.PI)
      svg.dispatchEvent(at("pointermove", start.x + swing * 20, start.y + swing * 60))
      low = Math.min(low, position())
      high = Math.max(high, position())
    })
    if (!(high - low > 10)) throw new NothingMoved("le point n'a pas bougé")
    return sample
  } finally {
    svg.dispatchEvent(at("pointerup", start.x, start.y))
    Reflect.deleteProperty(svg, "setPointerCapture")
  }
}
