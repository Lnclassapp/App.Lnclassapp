import type { ChangeEvent } from "react"

const MAX_DIGITS = 10

/** Un numéro ivoirien commence par 0 : un 225 en tête est toujours l'indicatif. */
export const phoneDigits = (raw: string): string =>
  raw
    .replace(/\D/g, "")
    .replace(/^(00)?225/, "")
    .slice(0, MAX_DIGITS)

const clean = ({ currentTarget: field }: ChangeEvent<HTMLInputElement>): void => {
  const value = phoneDigits(field.value)
  if (value === field.value) return
  field.value = value
  field.setSelectionRange(value.length, value.length)
}

/** Le contrôleur `phone-digits`, à étaler sur le `Field` du numéro : chiffres seuls, indicatif retiré, 10 chiffres au plus. */
export const usePhoneDigits = (value: string | null = null) => ({ defaultValue: phoneDigits(value ?? ""), onChange: clean })
