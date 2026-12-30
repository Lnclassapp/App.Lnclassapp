import type { Figure } from "@lnclass/trial-contract"
import { useEffect, useRef, useState } from "react"

// Liste blanche, comme figure_controller chez Rails : un type inconnu n'importe rien. Chaque sorte est un fichier chargé à la demande.
const KINDS = {
  geometry: () => import("@figures/geometry.js"),
  coordinate_plane: () => import("@figures/coordinate_plane.js"),
  number_line: () => import("@figures/number_line.js"),
  stat_chart: () => import("@figures/stat_chart.js"),
  solid: () => import("@figures/solid.js"),
  timeline: () => import("@figures/timeline.js"),
  map: () => import("@figures/map.js"),
  diagram: () => import("@figures/diagram.js"),
  plate: () => import("@figures/plate.js"),
  optics: () => import("@figures/optics.js"),
  molecule: () => import("@figures/molecule.js"),
}

const isKind = (type: string): type is keyof typeof KINDS => Object.hasOwn(KINDS, type)

/** Une figure affichée plus étroite que son dessin agrandit ses étiquettes, jusqu'à 1,4 fois. */
function fitText(canvas: HTMLElement) {
  const svg = canvas.querySelector("svg")
  const width = svg?.getBoundingClientRect().width
  if (svg && width) canvas.style.setProperty("--figure-text", Math.min(1.4, Math.max(1, svg.viewBox.baseVal.width / width)).toFixed(2))
}

export function FigureView({ figure }: { figure: Figure }) {
  const canvas = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<"loading" | "ready" | "error">("loading")
  const [role, setRole] = useState<"img" | "group">("img")
  const [spoken, setSpoken] = useState("")

  useEffect(() => {
    const target = canvas.current
    if (!target) return
    let gone = false
    let stop = () => {}

    async function draw(element: HTMLElement) {
      if (!isKind(figure.type)) throw new Error(`figure : sorte inconnue « ${figure.type} »`)
      const { create } = await KINDS[figure.type]()
      if (gone) return
      const drawing = await create(element, { ...figure.spec }, { announce: setSpoken, controls: [] })
      if (gone) return drawing.destroy?.()
      const resize = new ResizeObserver(() => fitText(element))
      resize.observe(element)
      fitText(element)
      setRole(drawing.interactive ? "group" : "img")
      setState("ready")
      stop = () => {
        resize.disconnect()
        drawing.destroy?.()
      }
    }

    draw(target).catch((error: unknown) => {
      console.warn("figure : description seule", error)
      if (!gone) setState("error")
    })
    return () => {
      gone = true
      stop()
      target.replaceChildren()
    }
  }, [figure])

  return (
    <figure data-figure-state={state} className="rounded-card border border-line bg-paper p-3">
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: role vaut img ou group, qui portent tous deux un nom */}
      <div ref={canvas} role={role} aria-label={figure.alt} className={state === "error" ? "hidden" : "figure-canvas"} />
      <figcaption className={state === "ready" ? "sr-only" : "mt-2 text-sm text-mute"}>{figure.alt}</figcaption>
      <p className="sr-only" aria-live="polite">
        {spoken}
      </p>
    </figure>
  )
}
