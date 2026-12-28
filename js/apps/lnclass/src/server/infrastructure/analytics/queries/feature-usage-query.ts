import { sql } from "@lnclass/db"
import { Definitions } from "@lnclass/domain/analytics/entities/definitions"
import { Door } from "@lnclass/domain/analytics/entities/door"
import { Feature } from "@lnclass/domain/analytics/entities/feature"
import { FeatureCatalog } from "@lnclass/domain/analytics/entities/feature-catalog"
import { round } from "@lnclass/domain/analytics/entities/rounding"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import type { FeatureAdoption, FeatureUsageReadPort } from "@lnclass/domain/analytics/ports/feature-usage-read-port"
import { type CalendarDate, daysBetween } from "@lnclass/domain/shared/calendar-date"
import { type Population, Sql } from "./sql.ts"

type Period = { from: CalendarDate; to: CalendarDate }

const MONTH = 30
const EVENT_NAMES = Object.keys(FeatureCatalog.FEATURE_OF)
const EVENT_FEATURES = Object.values(FeatureCatalog.FEATURE_OF)
const FEATURE_MAP = sql`SELECT * FROM unnest(${EVENT_NAMES}::text[], ${EVENT_FEATURES}::text[]) AS m(name, feature)`

const forEachKey = <K extends string, V>(keys: readonly K[], value: (key: K) => V): Record<K, V> =>
  Object.fromEntries(keys.map((key) => [key, value(key)])) as Record<K, V>

/**
 * Adoption, rétention S+4 et intérêt des portes. Les actifs viennent de l'agrégat hebdomadaire ; qui a utilisé quoi n'existe dans aucun
 * agrégat : seuls les événements du catalogue et de la période sont lus, par l'index (name, occurred_on).
 */
export class FeatureUsageQuery implements FeatureUsageReadPort {
  /** users : actifs du segment sur les semaines qui touchent la période ET ayant un usage dans la période (jamais plus que la base). */
  async adoption({ segment, from, to }: Period & { segment: Population }): Promise<Record<Feature, FeatureAdoption>> {
    const role = Sql.roleFor(segment)
    const rows = await Sql.rows(sql<{ feature: string | null; users: number; active_days: number | null }>`
      WITH base AS (
        SELECT DISTINCT user_id FROM analytics_weekly_actives
        WHERE role = ${role} AND week_start BETWEEN ${Sql.day(SchoolWeek.containing(from).monday)} AND ${Sql.day(to)}
      ),
      map AS (${FEATURE_MAP}),
      uses AS (
        SELECT map.feature, e.user_id, COUNT(DISTINCT e.occurred_on) AS days
        FROM analytics_events e JOIN map ON map.name = e.name JOIN base ON base.user_id = e.user_id
        WHERE e.role = ${role} AND e.occurred_on BETWEEN ${Sql.day(from)} AND ${Sql.day(to)}
        GROUP BY 1, 2
      )
      SELECT feature, COUNT(*) AS users, AVG(days) * ${sql.lit(MONTH)} / ${sql.lit(daysBetween(from, to) + 1)} AS active_days FROM uses GROUP BY 1
      UNION ALL SELECT NULL, COUNT(*), NULL FROM base`)
    const byFeature = new Map(rows.map((row) => [row.feature, row]))
    const base = byFeature.get(null)?.users ?? 0
    return forEachKey(Feature.ALL, (feature) => {
      const row = byFeature.get(feature)
      return { users: row?.users ?? 0, base, activeDays: row ? round(row.active_days ?? 0, 1) : null }
    })
  }

  async retentionS4({ segment, week }: { segment: Population; week: SchoolWeek }): Promise<Record<Feature, number | null>> {
    const before = week.shift(-4)
    const rows = await Sql.rows(sql<{ feature: string; cohort: number; retained: number }>`
      WITH map AS (${FEATURE_MAP}),
      used AS (
        SELECT DISTINCT map.feature, e.user_id, (e.occurred_on >= ${Sql.day(week.monday)}) AS this_week
        FROM analytics_events e JOIN map ON map.name = e.name
        WHERE e.role = ${Sql.roleFor(segment)} AND e.user_id IS NOT NULL
          AND (e.occurred_on BETWEEN ${Sql.day(before.monday)} AND ${Sql.day(before.sunday)}
               OR e.occurred_on BETWEEN ${Sql.day(week.monday)} AND ${Sql.day(week.sunday)})
      )
      SELECT before.feature, COUNT(*) AS cohort, COUNT(again.user_id) AS retained
      FROM used before LEFT JOIN used again ON again.feature = before.feature AND again.user_id = before.user_id AND again.this_week
      WHERE NOT before.this_week
      GROUP BY 1`)
    const rates = new Map(rows.map((row) => [row.feature, Definitions.rate(row.retained, row.cohort)]))
    return forEachKey(Feature.ALL, (feature) => rates.get(feature) ?? null)
  }

  async interest({ from, to }: Period): Promise<Record<Door, number>> {
    const rows = await Sql.rows(sql<{ door: string; accounts: number }>`
      SELECT properties->>'feature' AS door, COUNT(DISTINCT COALESCE(user_id::text, visitor_id::text)) AS accounts
      FROM analytics_events
      WHERE name = 'feature_interest' AND occurred_on BETWEEN ${Sql.day(from)} AND ${Sql.day(to)}
        AND properties->>'feature' = ANY(${[...Door.ALL]}::text[])
      GROUP BY 1`)
    const counts = new Map(rows.map((row) => [row.door, row.accounts]))
    return forEachKey(Door.ALL, (door) => counts.get(door) ?? 0)
  }
}
