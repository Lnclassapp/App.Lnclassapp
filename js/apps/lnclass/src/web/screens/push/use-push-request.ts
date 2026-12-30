import { type ChangeEvent, useCallback, useState } from "react"

const STUDENT_AUDIENCES = ["all", "students"]

/**
 * `push-request` : la case « Prévenir les élèves » suit l'audience de l'annonce. Fermée et décochée pour « Enseignants » et
 * « Directions » ; de nouveau ouverte pour « Tous » et « Élèves », sans se recocher seule.
 */
export function usePushRequest(audience: string | null | undefined, initial = false) {
  const open = !audience || STUDENT_AUDIENCES.includes(audience)
  const [wanted, setWanted] = useState(initial)
  // Décochée pendant le rendu : la case ne passe jamais, même un instant, par « cochée et fermée ».
  if (!open && wanted) setWanted(false)
  const onChange = useCallback((event: ChangeEvent<HTMLInputElement>) => setWanted(event.currentTarget.checked), [])
  return { disabled: !open, checked: open && wanted, onChange }
}
