import { Event, type EventRole } from "../../analytics/entities/event.ts"
import type { User } from "../entities/user.ts"

const isEventRole = (role: string): role is EventRole => (Event.ROLES as readonly string[]).includes(role)

/** Le rôle du compte pour le journal d'usage ; un rôle inconnu est une faute, comme dans Event. */
export function eventRole({ role }: Pick<User, "role">): EventRole {
  if (!isEventRole(role)) throw new Error(`rôle analytics inconnu : ${role}`)
  return role
}
