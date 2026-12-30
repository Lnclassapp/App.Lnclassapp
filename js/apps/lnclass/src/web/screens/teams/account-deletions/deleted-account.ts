import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { useEffect, useState } from "react"

const EVENT = "lnclass:account-deleted"

/** La fenêtre annonce la suppression ; la fiche en dessous, dans un autre routeur, dit alors « Compte supprimé ». */
export const announceDeletion = (requestedOn: CalendarDate): void => {
  window.dispatchEvent(new CustomEvent<CalendarDate>(EVENT, { detail: requestedOn }))
}

/** La date de la demande du compte supprimé depuis cette page, tant que le même numéro est affiché. */
export function useDeletion(contact: string): { requestedOn: CalendarDate | null; forget(): void } {
  const [deleted, setDeleted] = useState<{ contact: string; requestedOn: CalendarDate } | null>(null)
  useEffect(() => {
    const remember = (event: Event) => setDeleted({ contact, requestedOn: (event as CustomEvent<CalendarDate>).detail })
    window.addEventListener(EVENT, remember)
    return () => window.removeEventListener(EVENT, remember)
  }, [contact])
  return { requestedOn: deleted?.contact === contact ? deleted.requestedOn : null, forget: () => setDeleted(null) }
}
