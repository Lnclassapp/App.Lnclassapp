import type { CallReason } from "@lnclass/domain/analytics/entities/call-list"
import type { UserInterview } from "@lnclass/domain/analytics/entities/user-interview"
import type { UserUsage } from "@lnclass/domain/analytics/entities/user-usage"
import type { UserUsageChoice, UserUsageFilters, UserUsageRole } from "@lnclass/domain/analytics/ports/user-usage-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"

const text = z.string().optional()
export const UsersQuery = z.object({ week: text, role: text, school: text, classroom: text, segment: text, app: text, page: text })

export const USER_APPS = ["installed", "not_installed"] as const

export type UserRowModel = Omit<UserUsage, "userId" | "role">
export type UserListModel = {
  rows: UserRowModel[]
  total: number
  page: number
  pages: number
  /** Le premier jour de temps passé mesuré. */
  measuredSince: CalendarDate | null
  schools: readonly UserUsageChoice[]
  classrooms: readonly UserUsageChoice[]
}
export type CallEntryModel = Pick<UserUsage, "publicId" | "firstName" | "lastName" | "role" | "schoolName"> & { reason: CallReason }
export type CallListModel = { weekMonday: CalendarDate; entries: CallEntryModel[] }

/** failed : une lecture a échoué (500) ; list reste si elle seule a été lue, pour les filtres et la date de mesure. */
export type UsersModel = {
  askedWeek: string | null
  today: CalendarDate
  role: UserUsageRole
  filters: UserUsageFilters
} & ({ failed: true; list: UserListModel | null } | { failed: false; list: UserListModel; callList: CallListModel })

export type UserInterviewModel = Pick<UserInterview, "state" | "notes"> & {
  contactedAt: string | null
  interviewedAt: string | null
  /** La version relue au moment d'écrire. */
  updatedAt: string | null
}
export type UserSheetModel = {
  usage: Omit<UserUsage, "userId" | "interviewState">
  interview: UserInterviewModel | null
  editorName: string | null
  viewerName: string | null
  /** key : la clé du libellé français, jamais une propriété du journal. */
  events: { key: string; at: string }[]
}
export type UserModel = { askedWeek: string | null; today: CalendarDate } & ({ failed: true } | ({ failed: false } & UserSheetModel))
