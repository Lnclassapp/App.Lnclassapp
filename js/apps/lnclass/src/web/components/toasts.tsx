import { useCallback, useEffect, useRef, useState } from "react"
import components from "#i18n/generated/shared/components.ts"
import { scope } from "#i18n/index.ts"
import { type Flash, type ToastType, toastTypeFor } from "#web/lib/flash.ts"
import { useMaybeRouter } from "#web/lib/navigation-hooks.ts"
import { dismissToast, leaveToasts, settleToasts, showHeldFlash, type ToastAction, type ToastItem, useToasts } from "#web/lib/toasts.ts"
import { useAction } from "#web/lib/use-action.ts"
import { Icon, type IconName } from "./icon.tsx"

const t = scope(components, "components.toast")

const TYPES: Record<ToastType, { icon: IconName; tone: string; bar: string; delay: number }> = {
  success: { icon: "check-circle", tone: "text-success", bar: "bg-success", delay: 5000 },
  info: { icon: "information-circle", tone: "text-info", bar: "bg-info", delay: 5000 },
  warning: { icon: "exclamation-triangle", tone: "text-warning", bar: "bg-warning", delay: 8000 },
  // Une erreur reste à l'écran jusqu'à sa croix.
  error: { icon: "x-circle", tone: "text-error", bar: "bg-error", delay: 0 },
}

type ToastProps = Omit<ToastItem, "id"> & { id?: string; onDismiss?: () => void }

/** `ui_toast` : se ferme seul, sauf au survol et au focus. */
export function Toast({ id, message, type, title, persistent = false, action, onDismiss }: ToastProps) {
  const { icon, tone, bar, delay } = TYPES[type]
  const wait = persistent ? 0 : delay
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pause = useCallback(() => clearTimeout(timer.current), [])
  const resume = useCallback(() => {
    pause()
    if (wait > 0 && onDismiss) timer.current = setTimeout(onDismiss, wait)
  }, [pause, wait, onDismiss])
  useEffect(() => {
    resume()
    return pause
  }, [resume, pause])

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: le survol suspend la fermeture, rien d'autre
    <div
      id={id}
      role={type === "error" ? "alert" : undefined}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={resume}
      className="pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-card border border-line bg-white py-4 pr-2 pl-5 shadow-pop animate-slide-up"
    >
      <span className={`absolute inset-y-0 left-0 w-1 ${bar}`} aria-hidden="true" />
      <Icon name={icon} size="lg" className={tone} />
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="font-medium text-ink">{title ?? t(`.titles.${type}`)}</p>
        <p className="mt-0.5 text-sm text-mute">{message}</p>
      </div>
      {action && <ToastButton action={action} onDismiss={onDismiss} />}
      <button type="button" onClick={onDismiss} aria-label={t(".dismiss")} className="ui-icon-button -my-2 shrink-0">
        <Icon name="x-mark" />
      </button>
    </div>
  )
}

/** « Annuler », « Réessayer » : la notification part au départ de l'envoi. */
function ToastButton({ action, onDismiss }: { action: ToastAction; onDismiss: (() => void) | undefined }) {
  const { run } = useAction({ onSuccess: action.onSuccess })
  const send = () => {
    void run(action.href, { method: action.method ?? "post" })
    onDismiss?.()
  }
  return (
    <button
      type="button"
      onClick={send}
      className="min-h-tap shrink-0 rounded-ln px-3 text-sm font-medium text-brand-strong hover:bg-brand-soft"
    >
      {action.label}
    </button>
  )
}

const POSITION =
  "pointer-events-none fixed inset-x-0 z-50 flex flex-col items-center gap-3 p-4 sm:items-end sm:p-6 top-0 sm:top-auto sm:bottom-0 " +
  // Un écran `toastsBottom` a ses commandes en haut : au téléphone, les notifications passent en bas.
  "group-has-data-toasts-bottom/body:top-auto group-has-data-toasts-bottom/body:bottom-24 sm:group-has-data-toasts-bottom/body:bottom-0 " +
  // Comme `layouts/print` de Rails : jamais de notification sur une page à imprimer.
  "group-has-[.print-sheet]/body:hidden"

/** Les notifications de la page ; `flash` : celles que le serveur a rendues avec elle. Posé par la racine. */
export function Toasts({ flash }: { flash: readonly Flash[] }) {
  const [served, setServed] = useState(() =>
    flash.map(({ kind, message, title }, index) => ({ id: `flash-${index}`, type: toastTypeFor(kind), message, title: title ?? null })),
  )
  const items = useToasts()
  const router = useMaybeRouter()
  useEffect(() => {
    if (!router) return
    const left = router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation, pathChanged }) => {
      if (fromLocation && pathChanged) {
        setServed([])
        leaveToasts()
      }
      showHeldFlash(toLocation.state.flash, true)
    })
    const arrived = router.subscribe("onResolved", settleToasts)
    return () => {
      left()
      arrived()
    }
  }, [router])
  return (
    <div id="toasts" aria-live="polite" className={POSITION}>
      {served.map((item) => (
        <TimedToast key={item.id} {...item} dismiss={(id) => setServed((list) => list.filter((other) => other.id !== id))} />
      ))}
      {items.map((item) => (
        <TimedToast key={item.id} {...item} dismiss={dismissToast} />
      ))}
    </div>
  )
}

function TimedToast({ dismiss, ...item }: ToastItem & { dismiss: (id: string) => void }) {
  const latest = useRef(dismiss)
  latest.current = dismiss
  const { id } = item
  const onDismiss = useCallback(() => latest.current(id), [id])
  return <Toast {...item} onDismiss={onDismiss} />
}
