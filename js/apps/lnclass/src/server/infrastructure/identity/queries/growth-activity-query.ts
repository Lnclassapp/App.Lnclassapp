import { db, sql } from "@lnclass/db"
import type { RawBuilder } from "kysely"

const PAGE_SIZE = 25

export type GrowthEventKind = "signup" | "read" | "start" | "complete"
/** source : « all » pour toutes ; campaign : « » pour toutes. */
export type GrowthActivityFilters = { from: Date; to: Date; source: string; campaign: string }
export type GrowthEventRow = { kind: GrowthEventKind; events: number; learners: number }
export type GrowthChannelRow = { source: string; visits: number; signups: number; activated: number; eligible: number }
/** events : un genre sans événement est absent. */
export type GrowthActivity = { events: Partial<Record<GrowthEventKind, GrowthEventRow>>; channels: GrowthChannelRow[] }
/** id : le curseur de la page suivante. */
export type GrowthContactRow = { id: number; firstName: string; lastName: string; contact: string | null }

export class GrowthActivityQuery {
  static readonly PAGE_SIZE = PAGE_SIZE

  async call({ now, ...filters }: GrowthActivityFilters & { now: Date }): Promise<GrowthActivity> {
    const { rows } = await sql<GrowthEventRow>`
      ${eventRows(filters)}
      SELECT kind, COUNT(*) AS events, COUNT(DISTINCT e.student_id) AS learners
      ${matching(filters)}
      GROUP BY kind`.execute(db())
    return { events: Object.fromEntries(rows.map((row) => [row.kind, row])), channels: await channels(filters, now) }
  }

  /** PAGE_SIZE + 1 lignes au plus : la dernière dit seulement qu'il y a une suite. */
  async contacts({
    kind,
    afterId,
    ...filters
  }: GrowthActivityFilters & { kind: GrowthEventKind; afterId: number }): Promise<GrowthContactRow[]> {
    const { rows } = await sql<GrowthContactRow>`
      ${eventRows(filters)}
      SELECT DISTINCT u.id, u.first_name AS "firstName", u.last_name AS "lastName", u.contact
      ${matching(filters)}
        AND e.kind = ${kind} AND u.id > ${afterId}
      ORDER BY u.id LIMIT ${PAGE_SIZE + 1}`.execute(db())
    return rows
  }
}

/** Un événement provient d'une ligne métier datée : un envoi hors ligne qui retrouve sa copie ne produit pas un second rendu. */
const eventRows = ({ from, to }: GrowthActivityFilters): RawBuilder<unknown> => sql`
  WITH events AS (
    SELECT id AS student_id, 'signup' AS kind FROM users WHERE role = 'student' AND created_at >= ${from} AND created_at < ${to}
    UNION ALL
    SELECT student_id, 'read' FROM essential_reads WHERE first_read_at >= ${from} AND first_read_at < ${to}
    UNION ALL
    SELECT student_id, 'start' FROM exercise_sessions WHERE started_at >= ${from} AND started_at < ${to}
    UNION ALL
    SELECT student_id, 'complete' FROM exercise_sessions
      WHERE status = 'completed' AND completed_at >= ${from} AND completed_at < ${to}
  )`

const matching = ({ source, campaign }: GrowthActivityFilters): RawBuilder<unknown> => sql`
  FROM events e JOIN users u ON u.id = e.student_id AND u.anonymized_at IS NULL
  LEFT JOIN growth_visits v ON v.student_id = u.id
  WHERE (${source} = 'all' OR COALESCE(v.source, 'unknown') = ${source})
    AND (${campaign} = '' OR v.campaign = ${campaign})`

/**
 * Visites datées de leur arrivée ; inscrits datés de la création du compte. Pour l'activation, seules les cohortes ayant
 * sept jours de recul sont éligibles.
 */
async function channels({ from, to, source, campaign }: GrowthActivityFilters, now: Date): Promise<GrowthChannelRow[]> {
  const { rows } = await sql<GrowthChannelRow>`
    WITH arrivals AS (
      SELECT source, COUNT(*) AS visits FROM growth_visits
      WHERE created_at >= ${from} AND created_at < ${to} AND (${campaign} = '' OR campaign = ${campaign})
      GROUP BY source
    ), signups AS (
      SELECT COALESCE(v.source, 'unknown') AS source, COUNT(*) AS signups,
             COUNT(*) FILTER (WHERE u.created_at + interval '7 days' <= ${now}) AS eligible,
             COUNT(*) FILTER (WHERE u.created_at + interval '7 days' <= ${now} AND EXISTS (
               SELECT 1 FROM exercise_sessions e WHERE e.student_id = u.id AND e.status = 'completed'
               AND e.completed_at >= u.created_at AND e.completed_at < u.created_at + interval '7 days'
             )) AS activated
      FROM users u LEFT JOIN growth_visits v ON v.student_id = u.id
      WHERE u.role = 'student' AND u.anonymized_at IS NULL AND u.created_at >= ${from} AND u.created_at < ${to}
        AND (${campaign} = '' OR v.campaign = ${campaign})
      GROUP BY 1
    )
    SELECT source, COALESCE(visits, 0) AS visits, COALESCE(signups, 0) AS signups,
           COALESCE(activated, 0) AS activated, COALESCE(eligible, 0) AS eligible
    FROM arrivals FULL JOIN signups USING (source)
    WHERE (${source} = 'all' OR source = ${source})
    ORDER BY signups DESC, visits DESC, source`.execute(db())
  return rows
}
