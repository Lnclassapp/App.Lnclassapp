import { parameterize } from "@lnclass/domain/shared/natural-key"
import { type MouseEvent, type ReactNode, useContext, useEffect, useEffectEvent, useMemo, useRef } from "react"
import components from "#i18n/generated/shared/components.ts"
import { scope } from "#i18n/index.ts"
import { cx } from "#web/lib/cx.ts"
import { closeDialog, focusFirst, openDialog } from "#web/lib/dialog.ts"
import { useFrame } from "#web/lib/frame.ts"
import { ModalContext } from "#web/lib/modal-context.ts"
import { composeTitle } from "#web/lib/page-title.ts"
import { useShell } from "#web/lib/shell-context.tsx"
import { Button, type ButtonSize, type ButtonVariant } from "./button.tsx"
import { Icon, type IconName } from "./icon.tsx"

const t = scope(components, "components.modal")

const SIZES = { sm: "sm:max-w-sm", form: "sm:max-w-120", md: "sm:max-w-lg", lg: "sm:max-w-2xl" } as const
const PLACEMENTS = {
  center: null,
  sheet: "dialog-sheet",
  phone_sheet: "dialog-phone-sheet",
  phone_full: "dialog-phone-full",
  drawer: "dialog-drawer",
} as const
const HANDLES: Partial<Record<keyof typeof PLACEMENTS, string>> = { sheet: "lg:hidden", phone_sheet: "min-[700px]:hidden" }

export type ModalProps = {
  title: ReactNode
  /** Obligatoire si le titre n'est pas un texte ; sinon « modal-titre-de-la-fenetre ». */
  id?: string
  size?: keyof typeof SIZES
  placement?: keyof typeof PLACEMENTS
  /** Le bouton qui ouvre la fenêtre ; `triggerLabel` pour un bouton à icône seule. */
  trigger?: ReactNode
  triggerLabel?: string
  triggerVariant?: ButtonVariant
  triggerIcon?: IconName
  triggerSize?: ButtonSize
  triggerFull?: boolean
  triggerClassName?: string | undefined
  /** Sans JavaScript, le bouton est un lien vers cette page. */
  triggerHref?: string
  /** Un déclencheur dessiné par l'écran : il appelle `open`. */
  opener?: (open: (event?: MouseEvent) => void) => ReactNode
  /** Ouverte dès l'arrivée : l'écran d'une adresse de fenêtre (`/profile/name/edit`). */
  open?: boolean
  /** Où mène un envoi réussi quand la fenêtre est ouverte seule à son adresse : sans page dessous, il n'y a rien à relire. */
  home?: string | undefined
  /** Le nom de la page dans l'onglet, tant qu'elle est ouverte. */
  documentTitle?: string | undefined
  describedBy?: string | undefined
  /** `modal.footer` : la rangée de boutons. Un bouton de fermeture y prend `<ModalClose>`. */
  footer?: ReactNode
  onClose?: () => void
  children?: ReactNode
}

/** `ui_modal` : une `<dialog>` native ; focus piégé, Échap, clic sur le fond, focus rendu, fermée par un envoi réussi. */
export function Modal(props: ModalProps) {
  const { title, size = "md", placement = "center", open: startsOpen = false, describedBy, home, footer, onClose, children } = props
  const { user } = useShell()
  const documentTitle = props.documentTitle ? composeTitle(props.documentTitle, user?.role ?? null) : null
  const id = props.id ?? (typeof title === "string" ? `modal-${parameterize(title)}` : null)
  if (id === null) throw new Error("Modal : « id » est obligatoire quand le titre n'est pas un texte")
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<Element | null>(null)
  const previousTitle = useRef<string | null>(null)
  const parent = useContext(ModalContext)
  const frame = useFrame()

  const open = useEffectEvent((event?: MouseEvent) => {
    const element = dialog.current
    if (!element || element.matches(":modal")) return
    opener.current =
      event?.currentTarget ?? (document.activeElement === document.body ? (frame?.opener?.current ?? null) : document.activeElement)
    if (startsOpen && frame?.opener) frame.opener.current ??= opener.current
    element.removeAttribute("open")
    element.showModal()
    if (documentTitle && previousTitle.current === null) {
      previousTitle.current = document.title
      document.title = documentTitle
    }
    focusFirst(element)
  })
  const restoreTitle = useEffectEvent(() => {
    // Une navigation a pu changer le titre entre-temps : il reste alors tel quel.
    if (previousTitle.current !== null && document.title === documentTitle) document.title = previousTitle.current
    previousTitle.current = null
  })
  const closed = useEffectEvent(() => {
    restoreTitle()
    const active = document.activeElement
    // Le navigateur rend déjà le focus au déclencheur, sauf quand il était resté sur la page.
    if (opener.current instanceof HTMLElement && opener.current.isConnected && (!active || active === document.body)) opener.current.focus()
    opener.current = null
    onClose?.()
    if (startsOpen) frame?.close()
  })

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    const request = () => open()
    const close = () => closed()
    element.addEventListener("modal:open", request)
    element.addEventListener("close", close)
    if (startsOpen) open()
    return () => {
      element.removeEventListener("modal:open", request)
      element.removeEventListener("close", close)
      restoreTitle()
    }
  }, [startsOpen])

  const context = useMemo(
    () => ({
      home: frame ? undefined : (home ?? parent?.home),
      closesFrame: startsOpen || Boolean(parent?.closesFrame),
      close() {
        dialog.current?.close()
        parent?.close()
      },
    }),
    [parent, frame, home, startsOpen],
  )
  const show = (event?: MouseEvent) => {
    event?.preventDefault()
    openDialog(id)
  }
  const handle = HANDLES[placement]
  return (
    <div>
      {props.trigger !== undefined || props.triggerLabel !== undefined ? (
        <Button
          variant={props.triggerVariant ?? "secondary"}
          icon={props.triggerIcon}
          href={props.triggerHref}
          size={props.triggerSize}
          full={props.trigger !== undefined && props.triggerFull}
          className={props.triggerClassName}
          onClick={show}
          aria-haspopup="dialog"
          aria-controls={id}
          aria-label={props.trigger === undefined ? props.triggerLabel : undefined}
        >
          {props.trigger}
        </Button>
      ) : (
        props.opener?.(show)
      )}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: au clavier, Échap ferme déjà la fenêtre */}
      <dialog
        id={id}
        ref={dialog}
        open={startsOpen}
        suppressHydrationWarning
        aria-labelledby={`${id}-title`}
        aria-describedby={describedBy}
        onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
        className={cx("ui-dialog", SIZES[size], PLACEMENTS[placement])}
      >
        {handle && <span className={`sheet-handle mt-3 ${handle}`} aria-hidden="true" />}
        <div className="flex items-start justify-between gap-4 px-6 pt-6">
          <h2 id={`${id}-title`} className="font-display text-xl font-medium">
            {title}
          </h2>
          <button type="button" onClick={() => closeDialog(id)} aria-label={t(".close")} className="ui-icon-button -mt-2 -mr-2 shrink-0">
            <Icon name="x-mark" />
          </button>
        </div>
        <ModalContext value={context}>
          <div className="px-6 py-4">{children}</div>
          {footer && (
            <div data-autofocus-footer="" className="flex flex-col-reverse gap-3 border-t border-line px-6 py-4 sm:flex-row sm:justify-end">
              {footer}
            </div>
          )}
        </ModalContext>
      </dialog>
    </div>
  )
}

/** Un bouton qui ferme la fenêtre où il est (« Annuler »). */
export function ModalClose({ onClick, variant = "ghost", ...button }: Parameters<typeof Button>[0]) {
  return (
    <Button
      {...button}
      variant={variant}
      data-close=""
      onClick={(event) => {
        onClick?.(event)
        event.currentTarget.closest("dialog")?.close()
      }}
    />
  )
}
