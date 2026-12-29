import { t } from "@texts"
import { useEffect, useRef, useSyncExternalStore } from "react"
import { cx } from "../lib.tsx"
import { Button } from "./button.tsx"
import { Icon, type IconName } from "./icon.tsx"

/** delay 0 : une erreur reste affichée jusqu'à ce qu'on la ferme. */
const TYPES = {
  success: { icon: "success", tone: "text-success", bar: "bg-success", delay: 5000 },
  info: { icon: "info", tone: "text-info", bar: "bg-info", delay: 5000 },
  warning: { icon: "warning", tone: "text-warning", bar: "bg-warning", delay: 8000 },
  error: { icon: "error", tone: "text-error", bar: "bg-error", delay: 0 },
} satisfies Record<string, { icon: IconName; tone: string; bar: string; delay: number }>

type Message = { message: string; type?: keyof typeof TYPES; title?: string; action?: { label: string; run: () => void } }
type Shown = Message & { id: number }

let shown: readonly Shown[] = []
let count = 0
const listeners = new Set<() => void>()

function show(next: readonly Shown[]) {
  shown = next
  for (const listener of listeners) listener()
}

/** Appelable de partout : un envoi en arrière-plan n'a pas d'écran à lui. */
export function toast(message: Message): void {
  count += 1
  show([...shown, { ...message, id: count }])
}
export const dismissToast = (id: number): void => show(shown.filter((one) => one.id !== id))

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const NONE: readonly Shown[] = []

export function Toasts() {
  const toasts = useSyncExternalStore(
    subscribe,
    () => shown,
    () => NONE,
  )
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-3 px-gutter">
      {toasts.map((one) => (
        <Toast key={one.id} {...one} />
      ))}
    </div>
  )
}

function Toast({ id, message, type = "info", title, action }: Shown) {
  const { icon, tone, bar, delay } = TYPES[type]
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pause = () => clearTimeout(timer.current)
  const resume = () => {
    pause()
    if (delay > 0) timer.current = setTimeout(() => dismissToast(id), delay)
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: une minuterie par toast, lancée à son arrivée
  useEffect(() => {
    resume()
    return pause
  }, [])

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: le survol et le focus ne font que suspendre la fermeture
    <div
      role={type === "error" ? "alert" : undefined}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={resume}
      className="pointer-events-auto relative flex w-full max-w-sm animate-slide-up items-start gap-3 overflow-hidden rounded-card border border-line bg-white py-4 pr-2 pl-5 shadow-pop"
    >
      <span className={cx("absolute inset-y-0 left-0 w-1", bar)} aria-hidden="true" />
      <Icon name={icon} size="lg" className={tone} />
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="font-medium text-ink">{title ?? t(`components.toast.titles.${type}`)}</p>
        <p className="mt-0.5 text-sm text-mute">{message}</p>
      </div>
      {action && (
        <button
          type="button"
          onClick={() => {
            dismissToast(id)
            action.run()
          }}
          className="min-h-tap shrink-0 rounded-ln px-3 text-sm font-medium text-brand-strong hover:bg-brand-soft"
        >
          {action.label}
        </button>
      )}
      <button
        type="button"
        onClick={() => dismissToast(id)}
        aria-label={t("components.toast.dismiss")}
        className="ui-icon-button -my-2 shrink-0"
      >
        <Icon name="close" />
      </button>
    </div>
  )
}

type CopyButtonProps = { text: string; label: string; copied: string; failed?: string }

export function CopyButton({ text, label, copied, failed }: CopyButtonProps) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      toast({ type: "success", message: copied })
    } catch (error) {
      // Presse-papiers absent (page hors HTTPS) ou refusé par le navigateur : l'élève doit le savoir.
      console.warn("copie impossible", error)
      toast({ type: "error", message: failed ?? t("shared.clipboard.failed") })
    }
  }
  return (
    <Button variant="secondary" size="sm" icon="clipboard" onClick={copy}>
      {label}
    </Button>
  )
}
