import { useEffect, useState } from "react"
import type { ClassPickerModel } from "#contracts/classroom/class-picker.ts"
import type { Errors } from "#web/lib/api.ts"
import { focusFirst } from "#web/lib/dialog.ts"

type PickerPage = { picker: ClassPickerModel; errors?: Errors }

/** Un envoi refusé rend la page entière avec ses erreurs ; une panne ou un débit dépassé ailleurs, non. */
export const isPickerPage = (data: unknown): data is PickerPage => typeof data === "object" && data !== null && "picker" in data

/**
 * Le modèle affiché d'une page à cascade, que son envoi refusé remplace (`show`). `version` change avec lui : posée en `key`,
 * elle fait repartir les champs des valeurs du serveur.
 */
export function usePickerPage<T extends PickerPage>(loaded: T) {
  const [state, setState] = useState({ source: loaded.picker, page: loaded, version: 0 })
  if (state.source !== loaded.picker) setState({ source: loaded.picker, page: loaded, version: state.version + 1 })

  const { errors } = state.page
  // Après un refus, le focus et le défilement vont au champ en erreur, sinon à l'alerte.
  useEffect(() => {
    if (errors) focusFirst(document.body)
  }, [errors])

  return {
    page: state.page,
    version: state.version,
    show: ({ data }: { data: unknown }) => {
      if (isPickerPage(data)) setState(({ source, version }) => ({ source, page: data as T, version: version + 1 }))
    },
  }
}
