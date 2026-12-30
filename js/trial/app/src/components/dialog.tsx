import { type ReactNode, useEffect, useRef } from "react"

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  return (
    <dialog ref={dialog} aria-labelledby="dialog-title" onClose={onClose} className="ui-dialog sm:max-w-sm">
      <div className="space-y-4 p-6 max-sm:pb-safe-action">
        <h2 id="dialog-title" className="text-xl font-medium text-ink">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  )
}
