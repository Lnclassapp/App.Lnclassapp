import { parameterize } from "@lnclass/domain/shared/natural-key"
import { createContext, type KeyboardEvent, type ReactNode, useContext, useLayoutEffect, useRef, useState } from "react"
import { cx } from "#web/lib/cx.ts"
import { openDialog } from "#web/lib/dialog.ts"
import { isCurrent } from "#web/lib/navigation.ts"
import { useCurrentPath } from "#web/lib/shell-context.tsx"
import { A, type AProps } from "./a.tsx"
import { ModalLink } from "./frame.tsx"
import { Icon, type IconName } from "./icon.tsx"

const MenuContext = createContext<{ dismiss(): void }>({ dismiss() {} })
const GAP = 8

// Une entrée cachée à cette largeur ne reçoit pas le focus.
const entries = (menu: HTMLElement | null): HTMLElement[] =>
  [...(menu?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])].filter(
    (item) => item.getClientRects().length > 0,
  )

/** Le motif WAI-ARIA « menu button » : flèches, Début, Fin, Échap ; clic extérieur et Tab ferment. */
export function useMenu({ fixed = false } = {}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open) return
    place(menu.current, button.current, fixed)
    entries(menu.current)[0]?.focus({ preventScroll: true })
    const outside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    window.addEventListener("click", outside)
    if (!fixed) return () => window.removeEventListener("click", outside)
    const follow = () => place(menu.current, button.current, fixed)
    window.addEventListener("scroll", follow, true)
    window.addEventListener("resize", follow)
    return () => {
      window.removeEventListener("click", outside)
      window.removeEventListener("scroll", follow, true)
      window.removeEventListener("resize", follow)
    }
  }, [open, fixed])

  const keydown = (event: KeyboardEvent) => {
    if (!open) return
    const list = entries(menu.current)
    const index = list.indexOf(document.activeElement as HTMLElement)
    const moves: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: list.length - 1 }
    const move = moves[event.key]
    if (event.key === "Escape") {
      event.preventDefault()
      dismiss()
    } else if (event.key === "Tab") setOpen(false)
    else if (move !== undefined && list.length > 0) {
      event.preventDefault()
      list.at(move % list.length)?.focus()
    }
  }
  const dismiss = () => {
    setOpen(false)
    button.current?.focus()
  }
  return { open, toggle: () => setOpen((current) => !current), dismiss, root, button, menu, keydown }
}

/** Un menu `fixed` échappe à un tableau qui défile ; un menu ordinaire est décalé de ce qui dépasse de l'écran. */
function place(menu: HTMLElement | null, button: HTMLElement | null, fixed: boolean): void {
  if (!menu || !button) return
  const { clientWidth, clientHeight } = document.documentElement
  menu.style.translate = ""
  if (!fixed) {
    const { left, right } = menu.getBoundingClientRect()
    const shift = left < GAP ? GAP - left : right > clientWidth - GAP ? clientWidth - GAP - right : 0
    if (shift) menu.style.translate = `${shift}px 0`
    return
  }
  const anchor = button.getBoundingClientRect()
  const { offsetWidth: width, offsetHeight: height } = menu
  const left = menu.classList.contains("right-0") ? anchor.right - width : anchor.left
  const below = anchor.bottom + GAP
  const top = below + height > clientHeight && anchor.top - GAP - height >= 0 ? anchor.top - GAP - height : below
  Object.assign(menu.style, {
    position: "fixed",
    margin: "0",
    right: "auto",
    top: `${top}px`,
    left: `${Math.min(Math.max(GAP, left), clientWidth - width - GAP)}px`,
  })
}

export type DropdownProps = {
  label: string
  icon?: IconName
  /** Un contenu à la place de l'icône (avatar et nom), suivi d'un chevron. */
  trigger?: ReactNode
  align?: "start" | "end"
  id?: string
  /** Dans un tableau qui défile. */
  fixed?: boolean
  children: ReactNode
}

/** `ui_dropdown` ; ses entrées sont des `DropdownItem`. */
export function Dropdown({
  label,
  icon = "ellipsis-vertical",
  trigger,
  align = "end",
  id = `menu-${parameterize(label)}`,
  fixed = false,
  children,
}: DropdownProps) {
  const menu = useMenu({ fixed })
  const classes = trigger
    ? "flex min-h-tap cursor-pointer items-center gap-2 rounded-full py-1 pr-3 pl-1 transition hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-brand"
    : "ui-icon-button"
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: le clavier du menu est écouté autour du bouton et de sa liste
    <div ref={menu.root} className="relative inline-block" onKeyDown={menu.keydown}>
      <button
        ref={menu.button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={menu.open}
        aria-controls={id}
        aria-label={label}
        onClick={menu.toggle}
        className={classes}
      >
        {trigger ? (
          <>
            {trigger}
            <Icon name="chevron-down" variant="mini" size="sm" className="text-mute" />
          </>
        ) : (
          <Icon name={icon} />
        )}
      </button>
      <div
        id={id}
        ref={menu.menu}
        role="menu"
        aria-label={label}
        hidden={!menu.open}
        className={cx("ui-menu", fixed ? "z-50" : "z-30", align === "start" ? "left-0" : "right-0")}
      >
        <MenuItems dismiss={menu.dismiss}>{children}</MenuItems>
      </div>
    </div>
  )
}

export const MenuItems = ({ dismiss, children }: { dismiss(): void; children: ReactNode }) => (
  <MenuContext value={{ dismiss }}>{children}</MenuContext>
)

export type DropdownItemProps = {
  children: ReactNode
  /** Sans adresse ni fenêtre ni action, l'entrée est désactivée. */
  href?: string | null | undefined
  method?: AProps["method"]
  icon?: IconName | undefined
  tone?: "default" | "danger"
  /** `frame: "modal"` : l'adresse s'ouvre en fenêtre. */
  modal?: boolean
  /** L'identifiant d'une `Modal` déjà dans la page (une confirmation). */
  dialog?: string
  /** Un geste sans adresse. */
  onSelect?: () => void
  detail?: ReactNode
}

/** `ui_dropdown_item`. */
export function DropdownItem({
  children,
  href,
  method,
  icon,
  tone = "default",
  modal = false,
  dialog,
  onSelect,
  detail,
}: DropdownItemProps) {
  const { dismiss } = useContext(MenuContext)
  const path = useCurrentPath()
  const classes = cx("ui-menu-item", tone === "danger" ? "ui-menu-item-danger" : "ui-menu-item-default", detail ? "py-2" : null)
  const content = (
    <>
      {icon && <Icon name={icon} className="opacity-70" />}
      {detail ? (
        <span>
          <span className="block">{children}</span>
          <span className="block text-xs font-normal text-mute">{detail}</span>
        </span>
      ) : (
        <span>{children}</span>
      )}
    </>
  )
  if (dialog || onSelect) {
    const select = () => {
      dismiss()
      onSelect?.()
      if (dialog) openDialog(dialog)
    }
    const opens = dialog && ({ "aria-haspopup": "dialog", "aria-controls": dialog } as const)
    return (
      <button type="button" className={cx(classes, "cursor-pointer text-left")} role="menuitem" tabIndex={-1} {...opens} onClick={select}>
        {content}
      </button>
    )
  }
  if (!href)
    return (
      <span className={cx(classes, "opacity-50")} role="menuitem" aria-disabled="true" tabIndex={-1}>
        {content}
      </span>
    )
  const link = { href, className: classes, role: "menuitem", tabIndex: -1 }
  if (modal)
    return (
      <ModalLink {...link} onClick={dismiss}>
        {content}
      </ModalLink>
    )
  return (
    <A
      {...link}
      method={method}
      onClick={method ? dismiss : undefined}
      aria-current={!method && isCurrent(href, path) ? "page" : undefined}
    >
      {content}
    </A>
  )
}
