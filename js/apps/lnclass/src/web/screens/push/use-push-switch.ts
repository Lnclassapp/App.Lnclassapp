import { type ChangeEvent, useCallback } from "react"

/**
 * `push-switch` : la case « Automatique » envoie son formulaire dès qu'elle change. `ActionForm` pose `aria-busy` pendant
 * l'envoi et l'enlève à la réponse, même en échec.
 */
export function usePushSwitch() {
  const onChange = useCallback((event: ChangeEvent<HTMLInputElement>) => event.currentTarget.form?.requestSubmit(), [])
  return { onChange }
}
