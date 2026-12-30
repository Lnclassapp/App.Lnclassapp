import { type ReactNode, type RefObject, useEffect, useEffectEvent, useRef, useState } from "react"
import pinPad from "#i18n/generated/shared/pin_pad.ts"
import { scope } from "#i18n/index.ts"
import { useForm } from "#web/lib/forms.ts"
import { useHydrated } from "#web/lib/shell-context.tsx"
import { Icon } from "./icon.tsx"

const t = scope(pinPad, "shared.pin_pad")
const LENGTH = 4
const KEY = "min-h-14 rounded-ln bg-mist text-2xl font-medium text-ink active:bg-line focus-visible:outline-2 focus-visible:outline-brand"
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"]

export type PinPadProps = {
  prefix: string
  /** Le nom du champ, pour retrouver son erreur. */
  name?: string
  /** Le `Field` du code : seul visible sans JavaScript, il porte la valeur envoyée. */
  field: ReactNode
  hint?: ReactNode
  error?: string | null
  match?: string
  offline?: string
  /** `submit` envoie le formulaire au 4e chiffre ; `step` touche seulement le bouton. */
  mode?: "submit" | "step"
  /** Le bouton, à qui passer ces attributs : `(button) => <Button type="submit" {...button}>…</Button>`. */
  children: (button: { ref: RefObject<HTMLButtonElement | null>; disabled: boolean; "aria-disabled": boolean }) => ReactNode
}

/** `shared/_pin_pad` : le code en 4 cases et au pavé, dans un `ActionForm`. */
export function PinPad(props: PinPadProps) {
  const { prefix, name = "pin", field, hint, match = t(".match"), offline: offlineText = t(".offline"), mode = "submit", children } = props
  const { pending, accepted, offline, errors } = useForm()
  const error = props.error ?? errors[name]?.[0]
  const hydrated = useHydrated()
  const [digits, setDigits] = useState("")
  const [warned, setWarned] = useState(false)
  const block = useRef<HTMLDivElement>(null)
  const pad = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const complete = digits.length === LENGTH

  const visible = () => (pad.current?.getClientRects().length ?? 0) > 0
  const fill = (value: string) => {
    const input = block.current?.querySelector("input")
    if (input) input.value = value
  }
  const focusFirstKey = () => {
    if (visible()) pad.current?.querySelector<HTMLElement>("[data-digit]")?.focus({ preventScroll: true })
  }
  const add = (digit: string) => {
    if (pending || digits.length >= LENGTH) return
    const next = digits + digit
    setDigits(next)
    setWarned(false)
    fill(next.length === LENGTH ? next : "")
  }
  const erase = () => {
    if (pending) return
    setDigits(digits.slice(0, -1))
    fill("")
  }

  // Le bouton doit être actif pour partir : l'envoi suit l'affichage du 4e chiffre.
  const send = useEffectEvent(() => {
    if (mode === "step") button.current?.click()
    else button.current?.form?.requestSubmit(button.current)
  })
  useEffect(() => {
    if (complete) send()
  }, [complete])

  const settled = useEffectEvent(() => {
    // Réseau coupé : le code reste, un nouvel essai suffit ; code refusé : on recommence.
    if (offline) setWarned(true)
    else {
      setDigits("")
      fill("")
      focusFirstKey()
    }
  })
  const wasPending = useRef(false)
  useEffect(() => {
    if (wasPending.current && !pending) settled()
    wasPending.current = pending
  }, [pending])

  const keydown = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !visible()) return
    if (event.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)) return
    if (/^[0-9]$/.test(event.key)) add(event.key)
    else if (event.key === "Backspace") erase()
    else return
    event.preventDefault()
  })
  const takeOver = useEffectEvent(() => {
    block.current?.querySelector("[data-autofocus]")?.removeAttribute("data-autofocus")
    fill("")
    focusFirstKey()
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keydown(event)
    document.addEventListener("keydown", listen)
    return () => document.removeEventListener("keydown", listen)
  }, [])
  // Le pavé reste caché jusqu'à l'hydratation : avant, il ne peut pas prendre le focus.
  useEffect(() => {
    if (hydrated) takeOver()
  }, [hydrated])

  const key = (digit: string) => (
    <button key={digit} type="button" className={KEY} data-digit={digit} onClick={() => add(digit)}>
      {digit}
    </button>
  )
  return (
    <>
      <div id={`${prefix}-pin-field`} ref={block} hidden={hydrated}>
        {field}
      </div>
      <div id={`${prefix}-pin-pad`} ref={pad} hidden={!hydrated} aria-busy={pending || undefined} className="space-y-4">
        {hint && <p className="text-center text-sm text-mute">{hint}</p>}
        {error && (
          <p id={`${prefix}-pin-error`} role="alert" className="flex items-center justify-center gap-1.5 text-sm font-medium text-error">
            <Icon name="exclamation-circle" variant="mini" size="sm" />
            {error}
          </p>
        )}
        <div id={`${prefix}-pin-boxes`} aria-hidden="true" className="flex justify-center gap-3">
          {[0, 1, 2, 3].map((index) => (
            <span
              key={index}
              className={`grid size-14 place-items-center rounded-ln border-2 bg-white text-2xl text-ink ${index <= digits.length ? "border-brand" : "border-line"}`}
            >
              {index < digits.length && "●"}
            </span>
          ))}
        </div>
        <p id={`${prefix}-pin-status`} className="sr-only" aria-live="polite">
          {hydrated && t(".progress", { count: digits.length })}
        </p>
        <p
          id={`${prefix}-pin-check`}
          hidden={!accepted}
          role="status"
          className="flex items-center justify-center gap-2 text-sm font-medium text-success"
        >
          <Icon name="check-circle" size="lg" className="text-success" />
          <span>{match}</span>
        </p>
        <p id={`${prefix}-pin-offline`} hidden={!warned} role="alert" className="text-center text-sm text-error">
          {offlineText}
        </p>
        {/* biome-ignore lint/a11y/useSemanticElements: même rôle que la vue Rails */}
        <div id={`${prefix}-keypad`} role="group" aria-label={t(".keypad_label")} className="grid grid-cols-3 gap-3">
          {DIGITS.map(key)}
          <span aria-hidden="true" />
          {key("0")}
          <button type="button" className={`${KEY} grid place-items-center`} aria-label={t(".erase")} onClick={erase}>
            <Icon name="backspace" size="lg" />
          </button>
        </div>
      </div>
      {children({ ref: button, disabled: hydrated && !complete, "aria-disabled": hydrated && !complete })}
    </>
  )
}
