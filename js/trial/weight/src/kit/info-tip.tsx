import { t } from "@texts"
import { type MouseEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react"
import { FOCUS } from "../lib.tsx"
import { Icon } from "./icon.tsx"

const GUTTER = 16
const GAP = 4

/** Au toucher et au clavier, un <details> natif. À la souris, il flotte au survol ; un clic l'épingle dans le texte. */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [hovered, setHovered] = useState(false)

  useEffect(() => {
    const [box, bubble] = [details.current, panel.current]
    if (!hovered || !box || !bubble) return
    const place = () => {
      const icon = box.getBoundingClientRect()
      const { width, height } = bubble.getBoundingClientRect()
      const below = icon.bottom + GAP
      const fits = below + height <= innerHeight - GUTTER
      bubble.style.left = `${Math.max(GUTTER, Math.min(icon.left, innerWidth - width - GUTTER))}px`
      bubble.style.top = `${fits ? below : Math.max(GUTTER, icon.top - GAP - height)}px`
    }
    place()
    addEventListener("scroll", place, { capture: true, passive: true })
    return () => {
      removeEventListener("scroll", place, { capture: true })
      bubble.style.removeProperty("left")
      bubble.style.removeProperty("top")
    }
  }, [hovered])

  // Au toucher, pointerenter précède le clic : lui seul doit ouvrir.
  function enter(event: PointerEvent) {
    if (event.pointerType !== "mouse" || !details.current || details.current.open) return
    details.current.open = true
    setHovered(true)
  }
  function leave() {
    if (!hovered || !details.current) return
    details.current.open = false
    setHovered(false)
  }
  function pin(event: MouseEvent) {
    if (!hovered) return
    event.preventDefault()
    setHovered(false)
  }

  return (
    <details
      ref={details}
      data-floating={hovered ? "" : undefined}
      onPointerEnter={enter}
      onPointerLeave={leave}
      className="group inline-block align-middle"
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: <summary> s'ouvre déjà avec Entrée et Espace */}
      <summary
        onClick={pin}
        className={`summary-plain inline-grid size-tap cursor-pointer place-items-center rounded-full text-mute transition hover:bg-ink/5 hover:text-ink ${FOCUS}`}
      >
        <Icon name="info" size="sm" />
        <span className="sr-only">{t("components.info_tip.label", { label })}</span>
      </summary>
      <div
        ref={panel}
        className="mt-2 max-w-form rounded-ln bg-mist px-4 py-3 text-left text-sm font-normal text-ink group-data-floating:fixed group-data-floating:z-50 group-data-floating:mt-0 group-data-floating:w-max group-data-floating:max-w-bubble group-data-floating:shadow-pop"
      >
        {children}
      </div>
    </details>
  )
}
