import { InboxItem } from "@lnclass/domain/analytics/entities/inbox-item"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { WeekPulse } from "@lnclass/domain/analytics/entities/week-pulse"
import { ManageArticlesPolicy } from "@lnclass/domain/communication/policies/manage-articles-policy"
import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { DeletionRequest } from "@lnclass/domain/identity/entities/deletion-request"
import { DeleteUserPolicy } from "@lnclass/domain/identity/policies/delete-user-policy"
import { InviteTeamPolicy } from "@lnclass/domain/identity/policies/invite-team-policy"
import { RestoreSchoolStaffPolicy } from "@lnclass/domain/school/policies/restore-school-staff-policy"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { TeamHomeModel, TeamInboxItem } from "#contracts/teams/homes.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { TeamInboxReadRepository } from "#server/infrastructure/analytics/repositories/team-inbox-read-repository.ts"
import { WeeklyActivesReadRepository } from "#server/infrastructure/analytics/repositories/weekly-actives-read-repository.ts"
import { SchoolStaffQuery } from "#server/infrastructure/school/queries/school-staff-query.ts"

const ARCHIVED_STAFF_SHOWN = 5
/** « À traiter » : au plus INBOX_CAP lignes lues ; les INBOX_SHOWN premières s'affichent, les autres se replient. */
const INBOX_CAP = 20
const INBOX_SHOWN = 3

type Inbox = TeamInboxReadRepository

function inboxItem(item: InboxItem, now: Date, today: CalendarDate): TeamInboxItem {
  const requestedOn = toCalendarDate(item.since)
  const due =
    item.kind === "deletion_request"
      ? { dueOn: DeletionRequest.dueOn(requestedOn), stage: DeletionRequest.stage({ requestedOn, today }) }
      : null
  return { kind: item.kind, reference: item.reference, account: item.account, ageDays: item.ageDays(now), due }
}

/** Une ligne de plus que le plafond, pour savoir s'il y en a au-delà. */
async function pendingInbox(inbox: Inbox, now: Date, today: CalendarDate): Promise<TeamHomeModel["inbox"]> {
  const found = await inbox.pendingItems({ limit: INBOX_CAP + 1 })
  const items = found.slice(0, INBOX_CAP).map((item) => inboxItem(item, now, today))
  return { shown: items.slice(0, INBOX_SHOWN), folded: items.slice(INBOX_SHOWN), capped: found.length > INBOX_CAP }
}

/** La semaine en cours jusqu'à aujourd'hui contre les mêmes jours de S-1. */
async function weekPulse(inbox: Inbox, today: CalendarDate): Promise<TeamHomeModel["pulse"]> {
  const pulse = new WeekPulse({ today })
  const learners = await inbox.learnersBetween(pulse.current)
  return { learners, change: pulse.change(learners, await inbox.learnersBetween(pulse.previous)) }
}

/** Enseignants : le cumul de la nuit, null tant qu'il est vide ; à risque : la dernière semaine close, comme le Cockpit. */
async function figures(inbox: Inbox, today: CalendarDate): Promise<TeamHomeModel["figures"]> {
  const signups = await inbox.signupsOn({ date: today })
  const teachers = await new WeeklyActivesReadRepository().teachers({ week: SchoolWeek.containing(today) })
  const atRisk = await inbox.atRiskSchoolsCount({ week: SchoolWeek.lastClosed(today) })
  return { signups, activeTeachers: teachers > 0 ? teachers : null, atRisk }
}

/** Les directions retirées, pour qui peut les restaurer (admin, field). */
async function archivedStaff(actor: Actor): Promise<TeamHomeModel["archivedStaff"]> {
  if (!new RestoreSchoolStaffPolicy().call({ actor }).ok) return { shown: [], more: 0 }
  const rows = await new SchoolStaffQuery().archived()
  const shown = rows.slice(0, ARCHIVED_STAFF_SHOWN).map(({ name, gender, schoolPublicId, schoolName, archivedAt }) => ({
    name,
    gender,
    schoolPublicId,
    schoolName,
    archivedOn: toCalendarDate(archivedAt),
  }))
  return { shown, more: rows.length - shown.length }
}

export default (router: Router): void => {
  router.get("/api/teams", team(), async (c) => {
    const { actor } = c.var
    const now = new Date()
    const today = toCalendarDate(now)
    // Qui ne peut pas traiter les demandes de suppression (seul l'admin) ne les voit pas dans « À traiter ».
    const canDelete = new DeleteUserPolicy().call({ actor }).ok
    const kinds = InboxItem.KINDS.filter((kind) => canDelete || kind !== "deletion_request")
    const inbox = new TeamInboxReadRepository({ kinds })
    return c.json<TeamHomeModel>({
      today,
      inbox: await pendingInbox(inbox, now, today),
      pulse: await weekPulse(inbox, today),
      figures: await figures(inbox, today),
      canInvite: new InviteTeamPolicy().call({ actor }).ok,
      canManageBlog: new ManageArticlesPolicy().call({ actor }).ok,
      canManageCrm: new ManageCrmPolicy().call({ actor }).ok,
      archivedStaff: await archivedStaff(actor),
    })
  })
}
