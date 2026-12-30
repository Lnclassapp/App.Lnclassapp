import { useEffect, useState } from "react"
import type { DismissalReply } from "#contracts/communication/message-dismissals.ts"
import messages from "#i18n/generated/communication/messages.ts"
import { scope } from "#i18n/index.ts"
import type { Flash } from "#web/lib/flash.ts"
import { useMaybeRouter } from "#web/lib/navigation-hooks.ts"

const t = scope(messages, "communication.dismissal")
const listeners = new Set<(reply: DismissalReply) => void>()

/**
 * Masquer et réafficher : comme les flux Turbo de Rails, la réponse corrige la page sur place, sans la relire. « Annuler », dans la
 * notification, agit sur la page ouverte à ce moment-là.
 */
export function useDismissal(publicId: string) {
  const router = useMaybeRouter()
  const action = `/announcements/${publicId}/dismissal`
  const replace = (reply: DismissalReply): false => {
    router?.clearCache()
    for (const listener of [...listeners]) listener(reply)
    return false
  }
  // Le serveur dit le message ; « Annuler », qui corrige la page sur place, ne peut venir que d'ici.
  const dismissed = (reply: DismissalReply): false => {
    const undo = {
      label: t(".undo"),
      href: action,
      method: "delete",
      onSuccess: (data: unknown) => replace(data as DismissalReply),
    } as const
    replace(reply)
    const flash: Flash | undefined = reply.flash
    if (flash) flash.action = undo
    return false
  }
  return { action, dismissed, restored: replace }
}

/** Une valeur du serveur, corrigée par chaque masquage (`next`) jusqu'à la lecture suivante. `initial` et `next` : hors du composant. */
export function useDismissals<S, T>(served: S, initial: (served: S) => T, next: (current: T, reply: DismissalReply) => T): T {
  const [state, setState] = useState(() => ({ served, current: initial(served) }))
  const latest = state.served === served ? state : { served, current: initial(served) }
  if (latest !== state) setState(latest)
  useEffect(() => {
    const listener = (reply: DismissalReply) => setState(({ served, current }) => ({ served, current: next(current, reply) }))
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }, [next])
  return latest.current
}
