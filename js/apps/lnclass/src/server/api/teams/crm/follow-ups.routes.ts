import { parseIsoDate } from "@lnclass/domain/analytics/entities/iso-date"
import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import { ReassignFollowUp } from "@lnclass/domain/crm/use-cases/reassign-follow-up"
import { ScheduleFollowUp } from "@lnclass/domain/crm/use-cases/schedule-follow-up"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { addDays, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import { failure, type Result } from "@lnclass/domain/shared/result"
import {
  FollowUpBody,
  type FollowUpRow,
  type FollowUpsModel,
  type FollowUpsTab,
  type Member,
  type NewFollowUpModel,
  type PageOf,
  type SchoolFollowUpRow,
  type SchoolFollowUpsModel,
  type SignalRow,
} from "#contracts/teams/crm/follow-ups.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, notFound, sendResult } from "#server/http/responses.ts"
import { AssignableMembersQuery, type AssignableMembersQueryRow } from "#server/infrastructure/crm/queries/assignable-members-query.ts"
import { type FollowUpSignalsPage, FollowUpSignalsQuery } from "#server/infrastructure/crm/queries/follow-up-signals-query.ts"
import { type FollowUpsPage, FollowUpsQuery, type FollowUpsQueryRow } from "#server/infrastructure/crm/queries/follow-ups-query.ts"
import { FollowUpRepository } from "#server/infrastructure/crm/repositories/follow-up-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { crmOnly } from "./base.ts"

const DEFAULT_DELAY = 3 // jours

export default (router: Router): void => {
  router.get("/api/teams/schools/:school_public_id/follow-ups", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    if (!school) return notFound(c)
    const rows = await new FollowUpsQuery().forSchool({ schoolId: school.id })
    return c.json({
      schoolPublicId: school.publicId,
      today: today(),
      followUps: rows.map((row) => schoolRow(row, c.var.actor)),
    } satisfies SchoolFollowUpsModel)
  })

  router.get("/api/teams/follow-ups", team(), crmOnly, async (c) => {
    const { actor } = c.var
    const { userId } = actor
    const param = (name: string) => c.req.queries(name)?.at(-1)
    const orphansVisible = actor.teamRole === "admin"
    const allSchools = param("scope") === "all"
    const query = new FollowUpsQuery()
    const signalsQuery = new FollowUpSignalsQuery()
    const page = (name: string) => ({ page: param(name) ?? null })
    const signals = allSchools ? await signalsQuery.all(page("signals_page")) : await signalsQuery.mine({ userId, ...page("signals_page") })
    const mine = await query.mine({ userId, ...page("mine_page") })
    const orphans = orphansVisible ? await query.orphans(page("orphans_page")) : null
    return c.json({
      today: today(),
      tab: selectedTab(param, orphansVisible),
      allSchools,
      signals: signalsPage(signals, allSchools),
      mine: followUpsPage(mine, actor),
      orphans: orphans && followUpsPage(orphans, actor),
    } satisfies FollowUpsModel)
  })

  router.get("/api/teams/schools/:school_public_id/follow-ups/new", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    if (!school) return notFound(c)
    const members = await new AssignableMembersQuery().call()
    // Le responsable de l'école, sinon moi.
    const ownerId = await new FollowUpsQuery().ownerId({ schoolId: school.id })
    const assignee =
      members.find(({ userId }) => userId === ownerId) ?? members.find(({ userId }) => userId === c.var.actor.userId) ?? members[0]
    return c.json({
      schoolPublicId: school.publicId,
      members: members.map(memberModel),
      values: { due_on: addDays(today(), DEFAULT_DELAY), assignee_public_id: assignee?.publicId ?? "" },
    } satisfies NewFollowUpModel)
  })

  router.post("/api/teams/schools/:school_public_id/follow-ups", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    if (!school) return notFound(c)
    const { due_on, assignee_public_id, reason } = await readJson(c, FollowUpBody)
    const assignable = new AssignableMembersQuery()
    const assignee = (await assignable.call()).find(({ publicId }) => publicId === assignee_public_id)
    const result = await new ScheduleFollowUp({ followUps: new FollowUpRepository(), policy: new ManageCrmPolicy(), assignable }).call({
      actor: c.var.actor,
      schoolId: school.id,
      assigneeId: assignee?.userId ?? null,
      dueOn: parseIsoDate(due_on),
      reason,
    })
    const done = () => ({ flash: flashOf({ notice: t("teams.crm.follow_ups.create.done") }) })
    return sendResult(c, renameAssigneeError(result), done, { modelKey: "follow_up_form" })
  })
}

const today = () => toCalendarDate(systemClock.now())
const findSchool = (publicId: string) => new SchoolRepository().findByPublicId({ publicId })

/** L'onglet demandé ; sans onglet, celui dont une page est demandée ; « À relancer » par défaut. */
function selectedTab(param: (name: string) => string | undefined, orphansVisible: boolean): FollowUpsTab {
  const tab = param("tab") ?? ""
  const pages = (name: string) => isBlank(tab) && !isBlank(param(name) ?? null)
  if (orphansVisible && (tab === "orphans" || pages("orphans_page"))) return "orphans"
  return tab === "mine" || pages("mine_page") ? "mine" : "signals"
}

const schoolRow = (row: FollowUpsQueryRow, actor: Actor): SchoolFollowUpRow => ({
  publicId: row.publicId,
  assigneeName: row.assigneeAvailable ? row.assigneeName : null,
  dueOn: row.dueOn,
  reason: row.reason,
  reassignable: ReassignFollowUp.isAllowed({ actor, ownerId: row.ownerId }),
})
const followUpsPage = ({ rows, page, pages }: FollowUpsPage, actor: Actor): PageOf<FollowUpRow> => ({
  page,
  pages,
  rows: rows.map((row) => ({
    ...schoolRow(row, actor),
    schoolPublicId: row.schoolPublicId,
    schoolName: row.schoolName,
    drenaName: row.drenaName,
  })),
})
const signalsPage = ({ rows, page, pages }: FollowUpSignalsPage, withOwner: boolean): PageOf<SignalRow> => ({
  page,
  pages,
  rows: rows.map(({ schoolPublicId, schoolName, drenaName, ownerName, reasons }) => ({
    schoolPublicId,
    schoolName,
    drenaName,
    reasons,
    ...(withOwner && { ownerName }),
  })),
})

export const memberModel = ({ publicId, name }: AssignableMembersQueryRow): Member => ({ publicId, name })

/** Le use case parle d'ids, le formulaire de public_id. */
export function renameAssigneeError<T>(result: Result<T>): Result<T> {
  if (result.ok || !result.errors["assignee_id"]) return result
  const { assignee_id, ...errors } = result.errors
  return failure(result.code, { ...errors, assignee_public_id: assignee_id })
}
