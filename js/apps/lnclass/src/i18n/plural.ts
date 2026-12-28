/** La règle du français de rails-i18n : 0, 1 et 1,5 sont au singulier ; `zero` l'emporte s'il est écrit. */
export function pluralKey(count: number, forms: object): "zero" | "one" | "other" {
  if (count === 0 && Object.hasOwn(forms, "zero")) return "zero"
  return count >= 0 && count < 2 && Object.hasOwn(forms, "one") ? "one" : "other"
}
