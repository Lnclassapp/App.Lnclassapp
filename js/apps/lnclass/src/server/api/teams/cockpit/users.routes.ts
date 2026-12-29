import { UserSegments } from "@lnclass/domain/analytics/entities/user-segments"
import type { UserUsage } from "@lnclass/domain/analytics/entities/user-usage"
import { ReadCockpitPolicy } from "@lnclass/domain/analytics/policies/read-cockpit-policy"
import { type UserUsageFilters, UserUsageReadPort } from "@lnclass/domain/analytics/ports/user-usage-read-port"
import { BuildCallList, type BuildCallListValue } from "@lnclass/domain/analytics/use-cases/build-call-list"
import { ListUsers, type ListUsersValue } from "@lnclass/domain/analytics/use-cases/list-users"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { CockpitQuery } from "#contracts/teams/cockpit/base.ts"
import {
  type CallListModel,
  USER_APPS,
  type UserListModel,
  type UserModel,
  type UserRowModel,
  type UsersModel,
  UsersQuery,
} from "#contracts/teams/cockpit/users.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { UserUsageReadRepository } from "#server/infrastructure/analytics/repositories/user-usage-read-repository.ts"
import { choose, guarded, teamOrNotFound } from "./base.ts"
import { loadSheet, toSheet } from "./loads-user-sheet.ts"

const SCREEN = "cockpit_users"
const MAX_ID_LENGTH = 14
/** Un entier positif court ; tout le reste vaut la première page. */
const PAGE = /^\d{1,6}$/

export default (router: Router): void => {
  router.get("/api/teams/dashboard/users", signedIn(), teamOrNotFound, async (c) => {
    const params = readQuery(c, UsersQuery)
    const { actor } = c.var
    const today = toCalendarDate(new Date())
    const role = choose(params.role, UserUsageReadPort.ROLES, "students")
    const ports = { users: new UserUsageReadRepository(), policy: new ReadCockpitPolicy() }
    const page = Math.max(PAGE.test(params.page ?? "") ? Number(params.page) : 1, 1)

    const asked: UserUsageFilters = {
      school: idOf(params.school),
      classroom: idOf(params.classroom),
      segment: UserSegments.parse(params.segment),
      app: USER_APPS.find((app) => app === params.app) ?? null,
    }
    const base = { askedWeek: params.week ?? null, today, role }
    const listed = await guarded(SCREEN, () => new ListUsers(ports).call({ actor, role, filters: asked, page, today }))
    if (listed === null) return c.json<UsersModel, 500>({ ...base, filters: asked, failed: true, list: null }, 500)
    if (!listed.ok) return notFound(c)

    const { filters } = listed.value
    const list = toList(listed.value)
    const toCall = await guarded(SCREEN, () => new BuildCallList(ports).call({ actor, role, today }))
    if (toCall === null) return c.json<UsersModel, 500>({ ...base, filters, failed: true, list }, 500)
    if (!toCall.ok) return notFound(c)
    return c.json<UsersModel>({ ...base, filters, failed: false, list, callList: toCallList(toCall.value) })
  })

  router.get("/api/teams/dashboard/users/:public_id", signedIn(), teamOrNotFound, async (c) => {
    const { week } = readQuery(c, CockpitQuery)
    const today = toCalendarDate(new Date())
    const base = { askedWeek: week ?? null, today }
    const sheet = await loadSheet({ actor: c.var.actor, publicId: c.req.param("public_id"), today })
    if (sheet === null) return c.json<UserModel, 500>({ ...base, failed: true }, 500)
    if (!sheet.ok) return notFound(c)
    return c.json<UserModel>({ ...base, failed: false, ...toSheet(sheet.value) })
  })
}

/** Un identifiant public plausible, ou rien. */
const idOf = (value: string | undefined): string | null => (value?.trim() && value.length <= MAX_ID_LENGTH ? value : null)

const toList = ({ rows, total, page, pages, measuredSince, schools, classrooms }: ListUsersValue): UserListModel => ({
  rows: rows.map(toRow),
  total,
  page,
  pages,
  measuredSince,
  schools: schools.map(({ publicId, name }) => ({ publicId, name })),
  classrooms: classrooms.map(({ publicId, name }) => ({ publicId, name })),
})

function toRow({ userId: _, role: __, ...row }: UserUsage): UserRowModel {
  return row
}

const toCallList = ({ weekMonday, entries }: BuildCallListValue): CallListModel => ({
  weekMonday,
  entries: entries.map(({ usage: { publicId, firstName, lastName, role, schoolName }, reason }) => ({
    publicId,
    firstName,
    lastName,
    role,
    schoolName,
    reason,
  })),
})
