import type { SchoolTrend } from "@lnclass/domain/analytics/entities/school-trend"
import type { SchoolHealth } from "@lnclass/domain/analytics/ports/school-health-read-port"
import {
  SCHOOL_FILTERS,
  type SchoolHealthRowModel,
  type SchoolHealthsModel,
  SchoolHealthsQuery,
} from "#contracts/teams/cockpit/school-healths.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router, RoutesFile } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { SchoolHealthReadRepository } from "#server/infrastructure/analytics/repositories/school-health-read-repository.ts"
import { choose, readFrame, teamOrNotFound } from "./base.ts"

const PAGE_SIZE = 10
/** Plafond de « Voir plus » : la page reste légère, le filtre « En baisse » affine. */
const MAX_ROWS = 200

export const schoolHealthsRoutes =
  ({ maxRows = MAX_ROWS } = {}): RoutesFile =>
  (router: Router) => {
    router.get("/api/teams/dashboard/school_health", signedIn(), teamOrNotFound, async (c) => {
      const query = readQuery(c, SchoolHealthsQuery)
      const { week, model } = await readFrame(query.week)
      const schools = await new SchoolHealthReadRepository().schools({ week })
      const count = (status: SchoolTrend["status"]) => schools.filter(({ trend }) => trend.status === status).length
      const filter = choose(query.filter, SCHOOL_FILTERS, "all")
      const shown = filter === "down" ? schools.filter(({ trend }) => isDeclining(trend)) : schools
      const isExpanded = query.more === "1"
      const rows = shown.slice(0, isExpanded ? maxRows : PAGE_SIZE)
      return c.json<SchoolHealthsModel>({
        ...model,
        filter,
        total: schools.length,
        counts: { growing: count("growing"), stable: count("stable"), at_risk: count("at_risk") },
        rows: rows.map(toRow),
        remaining: isExpanded ? 0 : shown.length - rows.length,
        cappedTotal: isExpanded && shown.length > maxRows ? shown.length : null,
      })
    })
  }

export default schoolHealthsRoutes()

const isDeclining = ({ status, change }: SchoolTrend): boolean => status === "at_risk" || (change ?? 0) < 0

const toRow = ({ publicId, name, drena, series, trend, ...counts }: SchoolHealth): SchoolHealthRowModel => ({
  publicId,
  name,
  drena,
  learners: trend.learnersNow,
  series,
  status: trend.status,
  change: trend.change,
  nextStep: trend.nextStep,
  teachersActive: counts.teachersActive,
  teachersTotal: counts.teachersTotal,
  classesActive: counts.classesActive,
  classesTotal: counts.classesTotal,
})
