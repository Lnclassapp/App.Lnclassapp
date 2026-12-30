import { type RefObject, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react"
import { cx } from "#web/lib/cx.ts"

type Module = typeof import("@figures/geometry.js")
type Params = Readonly<Record<string, unknown>>
type Drawing = Awaited<ReturnType<Module["create"]>>

// Liste blanche : une sorte inconnue n'importe rien. Chaque sorte est un fichier chargé à la demande, avec les seuls
// paramètres qu'un curseur peut faire bouger.
const KINDS: Record<string, { load: () => Promise<Module>; ranges: readonly string[] }> = {
  geometry: { load: () => import("@figures/geometry.js"), ranges: [] },
  coordinate_plane: { load: () => import("@figures/coordinate_plane.js"), ranges: ["xmin", "xmax", "ymin", "ymax"] },
  number_line: { load: () => import("@figures/number_line.js"), ranges: ["min", "max", "step"] },
  stat_chart: { load: () => import("@figures/stat_chart.js"), ranges: [] },
  solid: { load: () => import("@figures/solid.js"), ranges: ["height", "side", "width", "depth", "radius"] },
  timeline: { load: () => import("@figures/timeline.js"), ranges: ["start", "end"] },
  map: { load: () => import("@figures/map.js"), ranges: [] },
  diagram: { load: () => import("@figures/diagram.js"), ranges: [] },
  plate: { load: () => import("@figures/plate.js"), ranges: [] },
  optics: { load: () => import("@figures/optics.js"), ranges: ["focal", "object_distance", "object_height"] },
  molecule: { load: () => import("@figures/molecule.js"), ranges: ["carbons"] },
}
const MAX_CONTROLS = 4

export type FigureControl = { param: string; min: number; max: number; step: number; label: string }
export type FigureProps = {
  kind: string
  params: Params
  controls?: readonly unknown[]
  /** Le texte lu à la place du dessin, et affiché s'il ne peut pas être tracé. */
  description: string
  /** `sheet` : le cahier d'une leçon ; `app` : la page d'un exercice, un corrigé. */
  frame?: "sheet" | "app"
}

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)

function isControl(control: unknown, ranges: readonly string[], params: Params): control is FigureControl {
  if (typeof control !== "object" || control === null) return false
  const { param, min, max, step, label } = control as Record<string, unknown>
  if (typeof param !== "string" || !ranges.includes(param) || !finite(params[param])) return false
  return finite(min) && finite(max) && finite(step) && max > min && step > 0 && typeof label === "string"
}

/** Une figure affichée plus étroite que son dessin agrandit ses étiquettes, jusqu'à 1,4 fois. */
function fitText(canvas: HTMLElement) {
  const svg = canvas.querySelector("svg")
  const width = svg?.getBoundingClientRect().width
  if (svg && width) canvas.style.setProperty("--figure-text", Math.min(1.4, Math.max(1, svg.viewBox.baseVal.width / width)).toFixed(2))
}

/** `catalog/figures/_figure` : une figure tracée dans le navigateur, ses curseurs, sa description de repli. */
export function Figure({ kind, params, controls = [], description, frame = "sheet" }: FigureProps) {
  const app = frame === "app"
  const canvas = useRef<HTMLDivElement>(null)
  const drawing = useRef<Drawing>(null)
  const live = useRef({ sliding: false, spoken: null as string | null, values: params })
  const [state, setState] = useState<"loading" | "ready" | "error">("loading")
  const [interactive, setInteractive] = useState(false)
  const [message, setMessage] = useState("")
  const source = JSON.stringify([kind, params, controls])

  const stop = () => {
    drawing.current?.destroy()
    drawing.current = null
  }
  const fail = (error: unknown) => {
    console.warn("figure : description seule", error)
    stop()
    canvas.current?.replaceChildren()
    setState("error")
  }
  const draw = useEffectEvent(async (element: HTMLElement, isGone: () => boolean) => {
    const sort = Object.hasOwn(KINDS, kind) ? KINDS[kind] : undefined
    if (!sort) throw new Error(`figure : sorte inconnue « ${kind} »`)
    const { create } = await sort.load()
    if (isGone()) return
    live.current = { sliding: false, spoken: null, values: params }
    const announce = (text: string) => {
      live.current.spoken = text
      if (!live.current.sliding) setMessage(text)
    }
    const figure = await create(element, { ...params }, { announce, controls })
    if (isGone()) return figure.destroy()
    drawing.current = figure
    fitText(element)
    setInteractive(figure.interactive === true)
    setState("ready")
  })
  const onError = useEffectEvent(fail)
  const onStop = useEffectEvent(stop)

  // biome-ignore lint/correctness/useExhaustiveDependencies: `source` dit si la figure a changé
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let gone = false
    setState("loading")
    setMessage("")
    const resize = new ResizeObserver(() => fitText(element))
    resize.observe(element)
    draw(element, () => gone).catch((error: unknown) => {
      if (!gone) onError(error)
    })
    return () => {
      gone = true
      resize.disconnect()
      onStop()
      element.replaceChildren()
    }
  }, [source])

  const ranges = (Object.hasOwn(KINDS, kind) && KINDS[kind]?.ranges) || []
  const usable = controls.slice(0, MAX_CONTROLS).filter((control) => isControl(control, ranges, params))
  const slide = (param: string, value: number) => {
    live.current = { sliding: true, spoken: null, values: { ...live.current.values, [param]: value } }
    try {
      drawing.current?.redraw({ ...live.current.values })
    } catch (error) {
      fail(error)
    }
  }
  const release = (caption: string) => {
    live.current.sliding = false
    live.current.spoken ??= caption
    setMessage(live.current.spoken)
  }

  return (
    <figure className={app ? "rounded-card border border-line bg-paper p-3" : "sheet-figure"} data-figure-state={state}>
      <Canvas ref={canvas} role={interactive && state === "ready" ? "group" : "img"} label={description} app={app} />
      <div className={app ? "mt-3 space-y-3" : "sheet-fields"}>
        {state === "ready" &&
          usable.map((control) => (
            <Slider
              key={`${source}-${control.param}`}
              control={control}
              start={Number(params[control.param])}
              onSlide={slide}
              onRelease={release}
            />
          ))}
      </div>
      <figcaption className={cx(app ? "mt-2 text-sm text-mute" : "sheet-muted", state === "ready" && "sr-only")}>{description}</figcaption>
      <div className="sr-only" aria-live="polite">
        {message}
      </div>
    </figure>
  )
}

const Canvas = ({
  ref,
  role,
  label,
  app,
}: {
  ref: RefObject<HTMLDivElement | null>
  role: "img" | "group"
  label: string
  app: boolean
}) => (
  // biome-ignore lint/a11y/useAriaPropsSupportedByRole: role vaut img ou group, qui portent tous deux un nom
  <div ref={ref} role={role} aria-label={label} className={app ? "figure-canvas" : "sheet-figure-canvas"} />
)

function Slider({
  control: { param, min, max, step, label },
  start,
  onSlide,
  onRelease,
}: {
  control: FigureControl
  start: number
  onSlide: (param: string, value: number) => void
  onRelease: (caption: string) => void
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const first = Math.min(max, Math.max(min, start))
  const [value, setValue] = useState(first)
  const caption = `${label} : ${String(value).replace(".", ",")}`
  const released = useEffectEvent(() => onRelease(caption))
  useLayoutEffect(() => {
    const field = input.current
    if (!field) return
    // Le navigateur cale la valeur sur un cran du curseur.
    setValue(Number(field.value))
    // `change` du navigateur : au relâchement ; celui de React suit chaque cran.
    const change = () => released()
    field.addEventListener("change", change)
    return () => field.removeEventListener("change", change)
  }, [])
  return (
    <label htmlFor={id} className="flex w-full flex-col gap-1">
      <span>{caption}</span>
      <input
        ref={input}
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        defaultValue={first}
        className="h-12 w-full"
        aria-valuetext={caption}
        onInput={(event) => {
          const next = Number(event.currentTarget.value)
          setValue(next)
          onSlide(param, next)
        }}
      />
    </label>
  )
}
