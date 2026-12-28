import type { InboxItemKind } from "@lnclass/domain/analytics/entities/inbox-item"
import { WeekPulse } from "@lnclass/domain/analytics/entities/week-pulse"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { TeamInboxItem } from "#contracts/teams/homes.ts"
import home from "#i18n/generated/teams/cockpit/home.ts"
import { l, scope } from "#i18n/index.ts"
import type { IconName } from "#web/components/icon.tsx"
import { DASH, MINUS, NBSP } from "./cockpit-helper.ts"

const t = scope(home, "teams.homes.show")

/** Icône et teinte de la pastille de chaque sorte de ligne. */
export const INBOX_ICONS: Readonly<Record<InboxItemKind, readonly [icon: IconName, tint: string]>> = {
  study_room_report: ["flag", "bg-warning-soft text-warning"],
  pending_teacher: ["user-plus", "bg-tint-indigo text-ink"],
  deletion_request: ["trash", "bg-tint-pink text-ink"],
}

/** L'écran qui traite la ligne ; la demande d'un enseignant se valide sur la fiche de l'établissement. */
export function teamInboxPath({ kind, reference }: Pick<TeamInboxItem, "kind" | "reference">): string {
  if (kind === "study_room_report") return "/teams/study-room-reports"
  if (kind === "pending_teacher") return `/teams/schools/${reference}`
  return "/teams/deletion-requests"
}

/** « reçu aujourd'hui », « en attente depuis 5 jours ». */
export const teamInboxAge = (days: number): string => (days === 0 ? t(".inbox.age_today") : t(".inbox.age", { count: days }))

/** « lun.–mar. » : du lundi à aujourd'hui, un seul jour le lundi. */
export function teamPulseDays(today: CalendarDate): string {
  const pulse = new WeekPulse({ today })
  const first = l(pulse.current.from, "%a.")
  return pulse.days === 1 ? t(".pulse.day", { first }) : t(".pulse.days", { first, last: l(today, "%a.") })
}

/** « ↑ +4 % », « ↓ −50 % », « 0 % » ; « — » sans point de comparaison. Le sens se dit par le signe et la flèche, jamais par la couleur. */
export function teamPulseChange(change: number | null): string {
  if (change === null) return DASH
  const [arrow, sign] = change > 0 ? ["↑ ", "+"] : change < 0 ? ["↓ ", MINUS] : ["", ""]
  return `${arrow}${t(".pulse.change", { sign, value: Math.abs(change), nbsp: NBSP })}`
}

/** « Mardi 8 décembre ». */
export function teamHomeDate(date: CalendarDate): string {
  const text = l(date, "%A %-d %B")
  return `${text.slice(0, 1).toUpperCase()}${text.slice(1)}`
}
