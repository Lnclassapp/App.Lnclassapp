import { useMemo } from "react"
import { reportBrowserEvent } from "#web/lib/share.ts"

/**
 * Le contrôleur `share-event` : un lien copié ou un QR montré s'écrit au journal d'usage, sans jamais bloquer.
 * `qrArea` se pose (`ref`) autour de la seule fenêtre du QR : son ouverture (`modal:open`, qui ne remonte pas) y est captée.
 */
export function useShareEvent(kind: "classroom" | "school") {
  return useMemo(() => {
    const report = (channel?: "qr") => reportBrowserEvent("class_link_shared", { kind, ...(channel && { channel }) })
    const qr = () => report("qr")
    return {
      copied: () => report(),
      qr,
      qrArea(area: HTMLElement | null) {
        area?.addEventListener("modal:open", qr, true)
        return () => area?.removeEventListener("modal:open", qr, true)
      },
    }
  }, [kind])
}
