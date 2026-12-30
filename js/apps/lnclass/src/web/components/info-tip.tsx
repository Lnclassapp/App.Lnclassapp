import { type MouseEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react"
import components from "#i18n/generated/shared/components.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "./icon.tsx"

const t = scope(components, "components.info_tip")
const GUTTER = 16
const GAP = 4

/** `ui_info_tip` : une aide dans la page au toucher et au clavier, une bulle flottante au survol de la souris. Jamais dans un `<p>`. */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [floating, setFloating] = useState(false)

  useEffect(() => {
    if (!floating) return
    const follow = () => requestAnimationFrame(place)
    const place = () => {
      const icon = details.current?.querySelector("summary")?.getBoundingClientRect()
      const box = panel.current
      if (!icon || !box?.isConnected || !details.current?.hasAttribute("data-floating")) return
      const { width, height } = box.getBoundingClientRect()
      const below = icon.bottom + GAP
      const above = below + height > window.innerHeight - GUTTER
      box.style.left = `${Math.max(GUTTER, Math.min(icon.left, window.innerWidth - width - GUTTER))}px`
      box.style.top = `${above ? Math.max(GUTTER, icon.top - GAP - height) : below}px`
    }
    const box = panel.current
    place()
    window.addEventListener("scroll", follow, { capture: true, passive: true })
    return () => {
      window.removeEventListener("scroll", follow, { capture: true })
      box?.style.removeProperty("left")
      box?.style.removeProperty("top")
    }
  }, [floating])

  const enter = (event: PointerEvent<HTMLDetailsElement>) => {
    if (event.pointerType !== "mouse" || event.currentTarget.open) return
    event.currentTarget.open = true
    setFloating(true)
  }
  const leave = (event: PointerEvent<HTMLDetailsElement>) => {
    if (!floating) return
    event.currentTarget.open = false
    setFloating(false)
  }
  // Un clic pendant le survol garde l'aide ouverte, dans la page.
  const pin = (event: MouseEvent) => {
    if (!floating) return
    event.preventDefault()
    setFloating(false)
  }
  return (
    <details
      ref={details}
      className="group inline-block align-middle"
      data-floating={floating ? "" : undefined}
      onPointerEnter={enter}
      onPointerLeave={leave}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: <summary> est un bouton natif, clavier compris */}
      <summary
        className="summary-plain inline-grid size-tap cursor-pointer place-items-center rounded-full text-mute transition hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
        onClick={pin}
      >
        <Icon name="information-circle" size="sm" />
        <span className="sr-only">{t(".label", { label })}</span>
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
