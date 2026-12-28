import { createContext, useContext } from "react"
import type { Errors } from "./api.ts"

export type FormState = {
  /** Le préfixe des noms, comme `form_with scope:` : `profile_name` → `profile_name[first_name]`. */
  scope: string | null
  values: Readonly<Record<string, unknown>>
  errors: Errors
  pending: boolean
  /** Accepté par le serveur ; la page suivante arrive. */
  accepted: boolean
  /** Le dernier envoi n'a pas pu partir : réseau coupé. */
  offline: boolean
}

export const FormContext = createContext<FormState>({
  scope: null,
  values: {},
  errors: {},
  pending: false,
  accepted: false,
  offline: false,
})

/** L'état du formulaire qui entoure le composant : erreurs, envoi en cours, valeurs de départ. */
export const useForm = (): FormState => useContext(FormContext)

const idOf = (name: string): string => name.replaceAll("]", "").replace(/[^-a-zA-Z0-9:.]/g, "_")

type FieldOptions = { id?: string | undefined; hint?: unknown; error?: string | null | undefined }

/** Les attributs qu'écrivent `form.field_id` et `form.field_name` de Rails, et la première erreur du champ. */
export function useFormField(name: string, { id, hint, error: own }: FieldOptions = {}) {
  const form = useForm()
  const fieldId = id ?? idOf(form.scope ? `${form.scope}_${name}` : name)
  const error = own ?? form.errors[name]?.[0] ?? null
  const describedBy = [hint ? `${fieldId}_hint` : null, error ? `${fieldId}_error` : null].filter(Boolean).join(" ")
  return {
    id: fieldId,
    name: form.scope ? `${form.scope}[${name}]` : name,
    value: form.values[name],
    error,
    aria: { "aria-invalid": error ? ("true" as const) : undefined, "aria-describedby": describedBy || undefined },
  }
}
