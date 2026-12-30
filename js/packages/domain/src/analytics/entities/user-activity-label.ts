import { Event } from "./event.ts"

const HIDDEN: readonly string[] = ["active_day"]
const OTHER = "other"

/** Nom du fait → clé sous teams.cockpit.users.activity.labels ; null pour un marqueur masqué. */
export const UserActivityLabel = {
  HIDDEN,
  OTHER,
  key(name: string | null): string | null {
    if (name !== null && HIDDEN.includes(name)) return null
    return Event.NAMES.find((known) => known === name) ?? OTHER
  },
}
