import { useEffect } from "react"

const DURATION = 3000
const FALL = 2500
const BURST_EVERY = 150
const COLORS = ["bg-brand", "bg-success", "bg-gold", "bg-teacher", "bg-team"]

/** Trois secondes de confettis depuis les deux bords ; rien si l'appareil demande moins d'animations. */
export function useConfetti(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const layer = document.createElement("div")
    layer.id = "confetti"
    layer.setAttribute("aria-hidden", "true")
    layer.className = "pointer-events-none fixed inset-0 z-50 overflow-hidden"
    document.body.append(layer)

    const bursts = setInterval(() => burst(layer), BURST_EVERY)
    const stop = setTimeout(() => clearInterval(bursts), DURATION)
    const remove = setTimeout(() => layer.remove(), DURATION + FALL)
    burst(layer)
    return () => {
      clearInterval(bursts)
      clearTimeout(stop)
      clearTimeout(remove)
      layer.remove()
    }
  }, [enabled])
}

/** Deux confettis par bord. */
const burst = (layer: HTMLElement): void => {
  for (const origin of [0, 100, 0, 100]) drop(layer, origin)
}

function drop(layer: HTMLElement, origin: number): void {
  const piece = document.createElement("span")
  piece.className = `absolute left-0 top-0 h-3 w-2 ${COLORS[Math.floor(Math.random() * COLORS.length)]}`
  layer.append(piece)

  const drift = (origin === 0 ? 1 : -1) * (15 + Math.random() * 35)
  const turns = (Math.random() * 3 + 1) * 360
  const frames = [
    { transform: `translate(${origin}vw, 40vh) rotate(0deg)`, opacity: 1 },
    {
      transform: `translate(${origin + drift * 0.6}vw, ${10 + Math.random() * 20}vh) rotate(${turns / 2}deg)`,
      opacity: 1,
      offset: 0.3,
    },
    { transform: `translate(${origin + drift}vw, 105vh) rotate(${turns}deg)`, opacity: 0.8 },
  ]
  const fall = piece.animate(frames, { duration: FALL, easing: "cubic-bezier(0.25, 0.1, 0.25, 1)", fill: "forwards" })
  // Une animation annulée retire aussi son confetti, avec la couche.
  fall.finished.then(
    () => piece.remove(),
    () => piece.remove(),
  )
}
