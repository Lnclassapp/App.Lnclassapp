import { t } from "@texts"
import { type ReactNode, type SyntheticEvent, useEffect, useId, useRef } from "react"
import { cx, type Slot } from "../lib.tsx"
import { Icon } from "./icon.tsx"

const SIZES = { sm: "sm:max-w-sm", form: "sm:max-w-120", md: "sm:max-w-lg", lg: "sm:max-w-2xl" }
const PLACEMENTS = {
  center: "",
  sheet: "dialog-sheet",
  phoneSheet: "dialog-phone-sheet",
  phoneFull: "dialog-phone-full",
  drawer: "dialog-drawer",
}
const HANDLES: Partial<Record<keyof typeof PLACEMENTS, string>> = { sheet: "lg:hidden", phoneSheet: "min-[700px]:hidden" }
const FIELDS = "input:not([type=hidden]):not([readonly]):not([disabled]), select, textarea"

/** Le premier champ en erreur, puis le premier champ, puis « Annuler » : jamais la croix. */
const firstTarget = (dialog: HTMLElement) =>
  ['[aria-invalid="true"]', FIELDS, "[data-focus-first]", "[data-modal-footer] button"]
    .map((selector) => dialog.querySelector<HTMLElement>(selector))
    .find((found) => found !== null)

/** Une <dialog> native : showModal() piège le focus et ferme avec Échap ; le fond ferme aussi, et le focus revient au déclencheur. */
export function useDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog || !open) return
    const opener = document.activeElement
    dialog.showModal()
    firstTarget(dialog)?.focus()
    return () => {
      dialog.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [open])
  return {
    ref,
    // « close » d'une boîte ouverte dans celle-ci remonte par React : seule la sienne compte.
    onClose: (event: SyntheticEvent) => event.target === ref.current && onClose(),
    onClick: (event: SyntheticEvent) => event.target === ref.current && onClose(),
  }
}

type ModalProps = {
  open: boolean
  onClose: () => void
  title: string
  size?: keyof typeof SIZES
  placement?: keyof typeof PLACEMENTS
  describedBy?: string
  /** Nomme l'onglet tant que la fenêtre est ouverte. */
  documentTitle?: string
  footer?: Slot
  children: ReactNode
}

export function Modal({
  open,
  onClose,
  title,
  size = "md",
  placement = "center",
  describedBy,
  documentTitle,
  footer,
  children,
}: ModalProps) {
  const id = useId()
  const dialog = useDialog(open, onClose)
  useEffect(() => {
    if (!open || !documentTitle) return
    const previous = document.title
    document.title = documentTitle
    return () => {
      if (document.title === documentTitle) document.title = previous
    }
  }, [open, documentTitle])
  const handle = HANDLES[placement]

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: au clavier, Échap ferme déjà la boîte
    <dialog
      {...dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={describedBy}
      className={cx("ui-dialog", SIZES[size], PLACEMENTS[placement])}
    >
      {handle && <span className={`sheet-handle mt-3 ${handle}`} aria-hidden="true" />}
      <div className="flex items-start justify-between gap-4 px-6 pt-6">
        <h2 id={`${id}-title`} className="font-display text-xl font-medium">
          {title}
        </h2>
        <CloseButton onClick={onClose} className="-mt-2 -mr-2" />
      </div>
      <div className="px-6 py-4">{children}</div>
      {footer && (
        <div data-modal-footer className="flex flex-col-reverse gap-3 border-t border-line px-6 py-4 sm:flex-row sm:justify-end">
          {footer}
        </div>
      )}
    </dialog>
  )
}

export function CloseButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={t("components.modal.close")} className={cx("ui-icon-button shrink-0", className)}>
      <Icon name="close" />
    </button>
  )
}
