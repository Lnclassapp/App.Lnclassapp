import { useEffect } from "react"
import { Icon } from "./icon.tsx"

const KEY = "min-h-14 rounded-ln bg-mist text-2xl font-medium text-ink active:bg-line focus-visible:outline-2 focus-visible:outline-brand"
const LENGTH = 4

/** Le code en 4 cases et 10 touches, comme shared/_pin_pad chez Rails. Le clavier de l'ordinateur marche aussi. */
export function PinPad({ pin, disabled, onChange }: { pin: string; disabled: boolean; onChange: (pin: string) => void }) {
  const press = (digit: string) => !disabled && pin.length < LENGTH && onChange(pin + digit)
  const erase = () => !disabled && onChange(pin.slice(0, -1))

  useEffect(() => {
    const type = (event: KeyboardEvent) => {
      if (/^\d$/.test(event.key)) press(event.key)
      if (event.key === "Backspace") erase()
    }
    addEventListener("keydown", type)
    return () => removeEventListener("keydown", type)
  })

  return (
    <div className="space-y-4">
      <div aria-hidden="true" className="flex justify-center gap-3">
        {[0, 1, 2, 3].map((box) => (
          <span
            key={box}
            className={`grid size-14 place-items-center rounded-ln border-2 bg-white text-2xl text-ink ${box === pin.length ? "border-brand" : "border-line"}`}
          >
            {box < pin.length ? "•" : ""}
          </span>
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        {pin.length} chiffres sur {LENGTH}
      </p>
      {/* biome-ignore lint/a11y/useSemanticElements: un pavé de touches n'est pas un groupe de champs */}
      <div role="group" aria-label="Pavé numérique" className="grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
          <button key={digit} type="button" className={KEY} onClick={() => press(digit)}>
            {digit}
          </button>
        ))}
        <span aria-hidden="true" />
        <button type="button" className={KEY} onClick={() => press("0")}>
          0
        </button>
        <button type="button" className={`${KEY} grid place-items-center`} aria-label="Effacer" onClick={erase}>
          <Icon name="backspace" className="size-6" />
        </button>
      </div>
    </div>
  )
}
