import { type InvalidEvent, useEffect, useRef, useState } from "react"

/** La même lecture que Numeric.parse au serveur : virgule ou point, moins ASCII ou Unicode, espaces des milliers. */
export function isReadableNumber(text: string): boolean {
  const value = text
    .trim()
    .replace("−", "-")
    .replace(/(\d)[ \u00a0\u202f](?=\d)/g, "$1")
    .replace(",", ".")
  return value === "" || /^-?\d+(?:\.\d+)?$/.test(value)
}

export function toggleSign(text: string): string {
  const value = text.trim()
  return /^[-−]/.test(value) ? value.slice(1) : `-${value}`
}

/** Une réponse en nombre : « ± », et le refus d'une saisie illisible, écrit sous le champ à sa sortie et à l'envoi. */
export function useNumeric(invalid: string) {
  const input = useRef<HTMLInputElement>(null)
  const [isRefused, setRefused] = useState(false)

  const validate = () => {
    const field = input.current
    if (!field) return
    field.setCustomValidity(isReadableNumber(field.value) ? "" : invalid)
    if (field.validity.valid) setRefused(false)
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: juge une fois la valeur déjà là (brouillon)
  useEffect(validate, [])

  const reveal = () => {
    if (input.current && !input.current.validity.valid) setRefused(true)
  }
  const flipSign = () => {
    const field = input.current
    if (!field) return
    field.value = toggleSign(field.value)
    field.dispatchEvent(new Event("input", { bubbles: true }))
    field.focus()
  }
  const onInvalid = (event: InvalidEvent<HTMLInputElement>) => {
    event.preventDefault() // jamais la bulle du navigateur
    reveal()
  }
  return { isRefused, flipSign, field: { ref: input, onInput: validate, onBlur: reveal, onInvalid } }
}
