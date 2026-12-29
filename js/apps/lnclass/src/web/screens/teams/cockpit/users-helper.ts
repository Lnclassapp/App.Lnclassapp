import type { UserUsage } from "@lnclass/domain/analytics/entities/user-usage"
import type { UserUsageRole } from "@lnclass/domain/analytics/ports/user-usage-read-port"
import { addDays, type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { UserInterviewModel, UserSheetModel } from "#contracts/teams/cockpit/users.ts"
import users from "#i18n/generated/teams/cockpit/users.ts"
import { roundHalfUp, scope } from "#i18n/index.ts"
import { whatsappUrl } from "#web/lib/share.ts"
import { DASH, dayLabel, withQuery } from "../cockpit-helper.ts"
import { COCKPIT_PATHS } from "./tabs.tsx"

const t = scope(users, "teams.cockpit.users")
/** L'indicatif de la Côte d'Ivoire. */
const COUNTRY_CODE = "225"
const ROLE_LISTS = { student: "students", teacher: "teachers", school_admin: "school_admins" } as const satisfies Record<
  UserUsage["role"],
  UserUsageRole
>

type Named = Pick<UserUsage, "firstName" | "lastName">

export const userPath = (publicId: string): string => `${COCKPIT_PATHS.users}/${publicId}`

/** « 07 01 02 03 04 » ; « — » sans numéro. */
export const userPhone = (contact: string | null): string => (contact?.trim() ? (contact.match(/\d{1,2}/g) ?? []).join(" ") : DASH)

export const userTel = (contact: string): string => `tel:+${COUNTRY_CODE}${contact}`

/** « 0 min », « 45 min », « 1 h 30 », « 12 h » ; « — » avant toute mesure. */
export function userDuration(seconds: number | null): string {
  if (seconds === null) return DASH
  const total = roundHalfUp(seconds / 60)
  if (total < 60) return t(".helper.minutes", { count: total })
  const hours = Math.floor(total / 60)
  const rest = total % 60
  return rest === 0 ? t(".helper.hours", { hours }) : t(".helper.hours_minutes", { hours, minutes: String(rest).padStart(2, "0") })
}

/** « aujourd'hui », « hier », « 3 déc. », « plus de 90 j » ; « — » : jamais actif. */
export function userLastActive(
  { lastActiveOn: day, lastActiveBeyondWindow }: Pick<UserUsage, "lastActiveOn" | "lastActiveBeyondWindow">,
  today: CalendarDate,
): string {
  if (day === null) return DASH
  if (lastActiveBeyondWindow) return t(".helper.beyond_window")
  if (day === today) return t(".helper.today")
  return day === addDays(today, -1) ? t(".helper.yesterday") : dayLabel(day)
}

/** « 1 déc. » ; l'année s'ajoute quand ce n'est pas l'année en cours. */
export const userSignedUp = (date: CalendarDate, today: CalendarDate): string =>
  date.slice(0, 4) === today.slice(0, 4) ? dayLabel(date) : `${dayLabel(date)} ${date.slice(0, 4)}`

/** Élève : « Lycée X · 3ème A » ; enseignant : « Lycée X + 1 » ; « — » sans lieu. */
export function userPlace(usage: Pick<UserUsage, "schoolName" | "classroomName" | "otherSchoolsCount">): string {
  const { schoolName, classroomName, otherSchoolsCount } = usage
  if (schoolName === null) return DASH
  if (classroomName !== null) return `${schoolName} · ${classroomName}`
  return otherSchoolsCount > 0 ? `${schoolName} + ${otherSchoolsCount}` : schoolName
}

/** « Android », « Installée » ou « — ». */
export const userApp = ({ app }: Pick<UserUsage, "app">): string => (app ? t(`.helper.app.${app}`) : DASH)

export const userFullName = ({ firstName, lastName }: Named): string => `${firstName ?? ""} ${lastName ?? ""}`

/** Le retour de la fiche : la liste du rôle de la personne. */
export const userListPath = ({ role }: Pick<UserUsage, "role">): string => withQuery(COCKPIT_PATHS.users, { role: ROLE_LISTS[role] })
export const userListLabel = ({ role }: Pick<UserUsage, "role">): string => t(`.index.roles.${ROLE_LISTS[role]}`)

/** « Élève · Lycée X · 3ème A · inscrit le 1 déc. » */
export function userSubtitle(usage: UserSheetModel["usage"], today: CalendarDate): string {
  const place = usage.schoolName === null ? [] : [userPlace(usage)]
  return [t(`.role.${usage.role}`), ...place, t(".show.signed_up", { date: userSignedUp(usage.signedUpOn, today) })].join(" · ")
}

/** Tutoiement et prénom pour l'élève, vouvoiement et nom complet pour l'adulte ; signée du prénom de l'équipier. */
export function userInvitation(usage: Named & Pick<UserUsage, "role">, sender: string | null): string {
  const isStudent = usage.role === "student"
  return t(isStudent ? ".show.invitation.informal" : ".show.invitation.formal", {
    name: isStudent ? usage.firstName : userFullName(usage),
    sender,
  })
}

export const userWhatsappUrl = (usage: Named & Pick<UserUsage, "role">, contact: string, sender: string | null): string =>
  whatsappUrl(userInvitation(usage, sender), `${COUNTRY_CODE}${contact}`)

/** « Pas encore contacté », « Contacté le 10 déc. », « Entretien fait le 10 déc. » */
export function userInterviewState(interview: UserInterviewModel | null): string {
  const { interviewedAt = null, contactedAt = null } = interview ?? {}
  if (interviewedAt) return t(".show.interview.state.interviewed", { date: userMomentDay(interviewedAt) })
  return contactedAt ? t(".show.interview.state.contacted", { date: userMomentDay(contactedAt) }) : t(".show.interview.state.none")
}

export const userMomentDay = (time: string): string => dayLabel(toCalendarDate(new Date(time)))

/** « 14 h 05 » */
export function userClock(time: string): string {
  const at = new Date(time)
  return `${at.getUTCHours()} h ${String(at.getUTCMinutes()).padStart(2, "0")}`
}

/** « 10 déc. · 14 h 05 » */
export const userMoment = (time: string): string => `${userMomentDay(time)} · ${userClock(time)}`
