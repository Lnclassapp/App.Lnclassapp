import { useEffect, useState } from "react"

const LENGTH = 4
const BORDERS = ["border-line", "border-success", "border-error"]

export type PinMatch = "ok" | "ko" | null

/**
 * Le contrôleur `pin-match` : dès 4 chiffres, dit en direct si la confirmation du code concorde ; le serveur refuse toujours deux codes
 * différents. `check` se pose en `onChange` des deux champs, relus ensemble : changer le code change aussi la réponse.
 */
export function usePinMatch({ pinId, confirmationId, statusId }: { pinId: string; confirmationId: string; statusId: string }) {
  const [state, setState] = useState<PinMatch>(null)
  // La bordure rendue avec la page : neutre, ou rouge après un refus.
  const [border, setBorder] = useState<string>()
  useEffect(() => {
    const field = document.getElementById(confirmationId)
    if (!field) return
    setBorder(BORDERS.find((name) => field.classList.contains(name)))
    const ids = (field.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean)
    if (!ids.includes(statusId)) field.setAttribute("aria-describedby", [...ids, statusId].join(" "))
  }, [confirmationId, statusId])

  const check = (): void => {
    const field = document.getElementById(confirmationId)
    const pin = document.getElementById(pinId)
    if (!(field instanceof HTMLInputElement && pin instanceof HTMLInputElement)) return
    const next = field.value.length < LENGTH ? null : field.value === pin.value ? "ok" : "ko"
    field.classList.remove(...BORDERS)
    const tone = next === null ? border : next === "ok" ? "border-success" : "border-error"
    if (tone) field.classList.add(tone)
    if (next === "ko") field.setAttribute("aria-invalid", "true")
    else if (next === "ok" || state === "ko") field.removeAttribute("aria-invalid")
    setState(next)
  }
  return { state, check }
}
