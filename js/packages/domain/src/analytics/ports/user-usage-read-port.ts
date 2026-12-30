import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { CallReason } from "../entities/call-list.ts"
import type { UserSegment } from "../entities/user-segments.ts"
import type { UserUsage } from "../entities/user-usage.ts"

const ROLES = ["students", "teachers", "school_admins"] as const
export type UserUsageRole = (typeof ROLES)[number]

/** school, classroom : identifiants publics, déjà nettoyés. */
export type UserUsageFilters = {
  readonly school: string | null
  readonly classroom: string | null
  readonly segment: UserSegment | null
  readonly app: "installed" | "not_installed" | null
}
export type UserUsagePage = { readonly rows: readonly UserUsage[]; readonly total: number }
export type UserUsageEvent = { readonly name: string; readonly occurredAt: Date }
export type UserUsageChoice = { readonly publicId: string; readonly name: string }

/** L'onglet « Utilisateurs » du Cockpit : liste, fiche, actions récentes, 10 à appeler, filtres. */
export interface UserUsageReadPort {
  /** per : 50 par défaut. */
  page(input: { role: UserUsageRole; filters: UserUsageFilters; page: number; today: CalendarDate; per?: number }): Promise<UserUsagePage>
  /** null si la personne est inconnue, anonymisée ou de l'équipe. */
  find(input: { publicId: string; today: CalendarDate }): Promise<UserUsage | null>
  /** limit : 30 par défaut. */
  recentEvents(input: { userId: number; limit?: number }): Promise<readonly UserUsageEvent[]>
  /** Avec numéro, non interviewés ; perReason : 50 par défaut. */
  callCandidates(input: {
    role: UserUsageRole
    today: CalendarDate
    perReason?: number
  }): Promise<Readonly<Record<CallReason, readonly UserUsage[]>>>
  schools(input: { role: UserUsageRole }): Promise<readonly UserUsageChoice[]>
  classrooms(input: { schoolPublicId: string }): Promise<readonly UserUsageChoice[]>
  /** Premier jour de temps passé mesuré. */
  measuredSince(): Promise<CalendarDate | null>
}

export const UserUsageReadPort = { ROLES } as const
