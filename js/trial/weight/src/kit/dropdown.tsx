import { type KeyboardEvent, type ReactNode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { cx, FOCUS, type Slot } from "../lib.tsx"
import { Icon, type IconName } from "./icon.tsx"

const GAP = 8
const ITEMS = '[role="menuitem"]:not([aria-disabled="true"])'

type DropdownProps = {
  label: string
  icon?: IconName
  trigger?: Slot
  align?: "start" | "end"
  /** Placé par rapport à la fenêtre : il échappe au défilement d'un tableau, qui le rognerait. */
  fixed?: boolean
  children: ReactNode
}

function placeFixed(menu: HTMLElement, button: DOMRect, alignEnd: boolean) {
  const { clientWidth, clientHeight } = document.documentElement
  const { offsetWidth: width, offsetHeight: height } = menu
  const below = button.bottom + GAP
  const above = button.top - GAP - height
  const left = alignEnd ? button.right - width : button.left
  Object.assign(menu.style, {
    position: "fixed",
    margin: "0",
    right: "auto",
    top: `${below + height > clientHeight && above >= 0 ? above : below}px`,
    left: `${Math.min(Math.max(GAP, left), clientWidth - width - GAP)}px`,
  })
}

/** À 390 px, un menu aligné à droite d'un bouton à gauche sortirait de l'écran : il est décalé de ce qui dépasse. */
function nudge(menu: HTMLElement) {
  menu.style.translate = ""
  const { left, right } = menu.getBoundingClientRect()
  const { clientWidth } = document.documentElement
  const shift = left < GAP ? GAP - left : right > clientWidth - GAP ? clientWidth - GAP - right : 0
  if (shift) menu.style.translate = `${shift}px 0`
}

export function Dropdown({ label, icon = "more", trigger, align = "end", fixed = false, children }: DropdownProps) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  const items = () => [...(menu.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])].filter((item) => item.getClientRects().length > 0)
  const place = useCallback(() => {
    if (!menu.current || !button.current) return
    if (fixed) placeFixed(menu.current, button.current.getBoundingClientRect(), align === "end")
    else nudge(menu.current)
  }, [fixed, align])

  // Les écouteurs de la page ne vivent que menu ouvert : une liste de 50 lignes n'en pose aucun au départ.
  // biome-ignore lint/correctness/useExhaustiveDependencies: items ne lit que des refs
  useLayoutEffect(() => {
    if (!open) return
    place()
    items()[0]?.focus({ preventScroll: true })
    if (!fixed) return
    addEventListener("scroll", place, true)
    addEventListener("resize", place)
    return () => {
      removeEventListener("scroll", place, true)
      removeEventListener("resize", place)
    }
  }, [open, fixed, place])

  useEffect(() => {
    if (!open) return
    const outside = (event: MouseEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener("click", outside)
    return () => document.removeEventListener("click", outside)
  }, [open])

  function dismiss() {
    setOpen(false)
    button.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!open) return
    if (event.key === "Tab") return setOpen(false)
    if (event.key === "Escape") {
      event.preventDefault()
      return dismiss()
    }
    const all = items()
    const at = all.indexOf(document.activeElement as (typeof all)[number])
    const moves: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }
    const next = moves[event.key]
    if (next === undefined || all.length === 0) return
    event.preventDefault()
    all.at(next % all.length)?.focus()
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: le clavier du menu, écouté une fois pour le bouton et ses entrées
    <div ref={root} className="relative inline-block" onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        onClick={() => setOpen(!open)}
        className={
          trigger
            ? `flex min-h-tap cursor-pointer items-center gap-2 rounded-full py-1 pr-3 pl-1 transition hover:bg-ink/5 ${FOCUS}`
            : "ui-icon-button"
        }
      >
        {trigger ?? <Icon name={icon} />}
        {trigger && <Icon name="chevronDown" size="sm" className="text-mute" />}
      </button>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Entrée et Espace cliquent déjà l'entrée choisie */}
      <div
        ref={menu}
        id={id}
        role="menu"
        tabIndex={-1}
        aria-label={label}
        hidden={!open}
        onClick={dismiss}
        className={cx("ui-menu", fixed ? "z-50" : "z-30", align === "end" ? "right-0" : "left-0")}
      >
        {children}
      </div>
    </div>
  )
}

type DropdownItemProps = {
  label: string
  detail?: string
  icon?: IconName
  tone?: "default" | "danger"
  href?: string
  onSelect?: () => void
}

/** Un lien, un bouton, ou une entrée éteinte sans l'un ni l'autre. */
export function DropdownItem({ label, detail, icon, tone = "default", href, onSelect }: DropdownItemProps) {
  const className = cx("ui-menu-item", tone === "danger" ? "ui-menu-item-danger" : "ui-menu-item-default", detail && "py-2")
  const content = (
    <>
      {icon && <Icon name={icon} className="opacity-70" />}
      <span>
        {label}
        {detail && <span className="block text-xs font-normal text-mute">{detail}</span>}
      </span>
    </>
  )
  const shared = { role: "menuitem", tabIndex: -1, className }
  if (href)
    return (
      <a {...shared} href={href}>
        {content}
      </a>
    )
  if (onSelect)
    return (
      <button type="button" {...shared} onClick={onSelect}>
        {content}
      </button>
    )
  return (
    <span {...shared} aria-disabled="true" className={`${className} opacity-50`}>
      {content}
    </span>
  )
}
