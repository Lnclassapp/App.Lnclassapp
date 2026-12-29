import { useEffect, useRef } from "react"
import navigation from "#i18n/generated/shared/navigation.ts"
import type { Flash } from "#web/lib/flash.ts"

/** L'envoi n'a pas pu partir : dit dans l'écran du compte, et amené sous les yeux. */
export function RequestFailed() {
  const message = useRef<HTMLParagraphElement>(null)
  useEffect(() => message.current?.scrollIntoView({ block: "nearest" }), [])
  return (
    <p ref={message} role="alert" className="rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
      {navigation.shared.navigation.account_panel.request_failed}
    </p>
  )
}

/** Le résultat d'un envoi, dans le panneau « Mon compte » : les notifications de la page restent derrière lui. */
export const PanelFlash = ({ flash: { kind, message } }: { flash: Flash }) => {
  const refused = kind === "alert"
  return (
    <p
      role={refused ? "alert" : "status"}
      className={`rounded-ln px-4 py-3 text-sm font-medium ${refused ? "bg-error-soft text-error" : "bg-success-soft text-success"}`}
    >
      {message}
    </p>
  )
}
