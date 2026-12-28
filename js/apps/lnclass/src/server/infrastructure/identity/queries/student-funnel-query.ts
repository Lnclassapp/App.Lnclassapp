import { db, sql } from "@lnclass/db"
import { Grading } from "@lnclass/domain/assessment/entities/grading"
import { Offer } from "@lnclass/domain/billing/entities/offer"
import { type CalendarDate, startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { RawBuilder } from "kysely"

/** La voie d'arrivée est celle de la première adhésion ; « none » : aucune adhésion. code = ancien code de classe (ADR-0085). */
const CHANNELS = ["standard", "link", "code", "none"] as const
const RETENTION_DAYS = [1, 7, 30] as const
/** Le plus petit score qui « réussit » au sens de Grading.reaches (note sur 20, ADR-0106) : 48, pas 50. */
const PASS_SCORE = Array.from({ length: 101 }, (_, score) => score).find((score) => Grading.reaches(score, Grading.PASS_THRESHOLD)) ?? 100
const STEPS = ["signed_up", "read_essential", "started", "passed_one", "passed_two", "passed_five"] as const

export type FunnelChannel = (typeof CHANNELS)[number]
export type FunnelGroup = "alone" | "classroom" | "none"
export type FunnelStep = (typeof STEPS)[number]
export type RetentionDay = (typeof RETENTION_DAYS)[number]
type Period = { from: Date; to: Date }

export type Steps = Readonly<Record<FunnelStep, number>>
const stepsFrom = (count: (step: FunnelStep) => number): Steps => ({
  signed_up: count("signed_up"),
  read_essential: count("read_essential"),
  started: count("started"),
  passed_one: count("passed_one"),
  passed_two: count("passed_two"),
  passed_five: count("passed_five"),
})
export const Steps = {
  zero: stepsFrom(() => 0),
  sum: (all: readonly Steps[]): Steps => stepsFrom((step) => all.reduce((total, steps) => total + steps[step], 0)),
  toArray: (steps: Steps): number[] => STEPS.map((step) => steps[step]),
  rate: (steps: Steps, step: FunnelStep): number | null => (steps.signed_up === 0 ? null : steps[step] / steps.signed_up),
}

/** eligible : élèves dont J+n est passé ; retained : ceux d'entre eux revenus à J+n ou plus tard. */
export type Retention = { readonly eligible: number; readonly retained: number }
export const Retention = {
  sum: (all: readonly Retention[]): Retention => ({
    eligible: all.reduce((total, { eligible }) => total + eligible, 0),
    retained: all.reduce((total, { retained }) => total + retained, 0),
  }),
  rate: ({ eligible, retained }: Retention): number | null => (eligible === 0 ? null : retained / eligible),
}
export type RetentionByDay = Readonly<Record<RetentionDay, Retention>>
const byDay = (retention: (day: RetentionDay) => Retention): RetentionByDay => ({ 1: retention(1), 7: retention(7), 30: retention(30) })

export type FunnelWeekRow = { weekOn: CalendarDate; channel: FunnelChannel; steps: Steps; retention: RetentionByDay }
/** partial : la semaine commence avant la période, seuls ses inscrits depuis le début de la période sont comptés. */
export type FunnelCohort = { weekOn: CalendarDate; signedUp: number; retention: RetentionByDay; partial: boolean }
export type FunnelRevenue = { activatedCards: number; amountXof: number; subscribedStudents: number; betaOpen: boolean }
/** medianActivationDays : un groupe sans activé est absent, le total aussi. */
export type StudentFunnelReport = {
  groups: Record<FunnelGroup, Steps>
  total: Steps
  medianActivationDays: Partial<Record<FunnelGroup | "total", number>>
  cohorts: FunnelCohort[]
  revenue: FunnelRevenue
}

type WeekRecord = { week_on: CalendarDate; channel: FunnelChannel } & Steps & Record<`${"eligible" | "retained"}_${RetentionDay}`, number>

/** L'entonnoir des élèves, lu en direct en trois requêtes. */
export class StudentFunnelQuery {
  static readonly CHANNELS = CHANNELS
  static readonly GROUPS: Readonly<Record<FunnelGroup, readonly FunnelChannel[]>> = {
    alone: ["standard"],
    classroom: ["link", "code"],
    none: ["none"],
  }
  static readonly RETENTION_DAYS = RETENTION_DAYS
  static readonly PASS_SCORE = PASS_SCORE
  static readonly STEPS = STEPS

  /** Une ligne par (semaine, voie) non vide, dans l'ordre. Semaine du lundi ; la base est en UTC, l'heure d'Abidjan aussi. */
  async weekly({ from, to, now = systemClock.now() }: Period & { now?: Date }): Promise<FunnelWeekRow[]> {
    const { rows } = await sql<WeekRecord>`
      ${facts({ from, to })}
      SELECT date_trunc('week', f.created_at)::date AS week_on, f.channel,
             COUNT(*) AS signed_up, COUNT(*) FILTER (WHERE f.has_read) AS read_essential,
             COUNT(*) FILTER (WHERE f.has_started) AS started, COUNT(*) FILTER (WHERE f.passed >= 1) AS passed_one,
             COUNT(*) FILTER (WHERE f.passed >= 2) AS passed_two, COUNT(*) FILTER (WHERE f.passed >= 5) AS passed_five,
             ${sql.join(RETENTION_DAYS.map((day) => retained(day, now)))}
        FROM f GROUP BY 1, 2 ORDER BY 1, 2`.execute(db())
    return rows.map((row) => ({
      weekOn: row.week_on,
      channel: row.channel,
      steps: stepsFrom((step) => row[step]),
      retention: byDay((day) => ({ eligible: row[`eligible_${day}`], retained: row[`retained_${day}`] })),
    }))
  }

  async call({ from, to, now = systemClock.now() }: Period & { now?: Date }): Promise<StudentFunnelReport> {
    const rows = await this.weekly({ from, to, now })
    const group = (name: FunnelGroup) =>
      Steps.sum(rows.filter(({ channel }) => StudentFunnelQuery.GROUPS[name].includes(channel)).map(({ steps }) => steps))
    return {
      groups: { alone: group("alone"), classroom: group("classroom"), none: group("none") },
      total: Steps.sum(rows.map(({ steps }) => steps)),
      medianActivationDays: await medians({ from, to }),
      cohorts: cohorts(rows, from),
      revenue: await revenue({ from, to }, toCalendarDate(now)),
    }
  }
}

/**
 * Un fait par élève inscrit dans la fenêtre, chacun lu sur son index (student_id). Les traces datées sont les seules sûres :
 * essential_reads.last_read_at est écrasé, d'où une rétention « revenu à J+n ou plus tard ».
 */
function facts({ from, to }: Period): RawBuilder<unknown> {
  const passed = sql`e.student_id = s.id AND e.status = 'completed' AND e.score_percent >= ${PASS_SCORE}`
  return sql`
    WITH s AS (
      SELECT u.id, u.created_at,
             COALESCE((SELECT cs.joined_via FROM classroom_students cs WHERE cs.student_id = u.id ORDER BY cs.id LIMIT 1), 'none') AS channel
        FROM users u
       WHERE u.role = 'student' AND u.anonymized_at IS NULL AND u.created_at >= ${from} AND u.created_at < ${to}
    ), f AS (
      SELECT s.id, s.created_at, s.channel,
             EXISTS (SELECT 1 FROM essential_reads r WHERE r.student_id = s.id) AS has_read,
             EXISTS (SELECT 1 FROM exercise_sessions e WHERE e.student_id = s.id) AS has_started,
             (SELECT COUNT(DISTINCT e.exercise_id) FROM exercise_sessions e WHERE ${passed}) AS passed,
             (SELECT MIN(e.completed_at) FROM exercise_sessions e WHERE ${passed}) AS first_pass_at,
             GREATEST(
               (SELECT MAX(r.last_read_at) FROM essential_reads r WHERE r.student_id = s.id),
               (SELECT MAX(GREATEST(e.started_at, e.completed_at)) FROM exercise_sessions e WHERE e.student_id = s.id),
               (SELECT MAX(a.answered_at) FROM question_attempts a JOIN exercise_sessions e ON e.id = a.exercise_session_id
                 WHERE e.student_id = s.id)
             ) AS last_active_at
        FROM s
    )`
}

function retained(day: RetentionDay, now: Date): RawBuilder<unknown> {
  const due = sql.raw(`f.created_at + INTERVAL '${day} days'`)
  return sql`COUNT(*) FILTER (WHERE ${due} <= ${now}) AS ${sql.id(`eligible_${day}`)},
    COUNT(*) FILTER (WHERE ${due} <= ${now} AND f.last_active_at >= ${due}) AS ${sql.id(`retained_${day}`)}`
}

const cohorts = (rows: readonly FunnelWeekRow[], from: Date): FunnelCohort[] =>
  [...Map.groupBy(rows, ({ weekOn }) => weekOn)].map(([weekOn, week]) => ({
    weekOn,
    signedUp: Steps.sum(week.map(({ steps }) => steps)).signed_up,
    partial: startOfDay(weekOn) < from,
    retention: byDay((day) => Retention.sum(week.map(({ retention }) => retention[day]))),
  }))

// Un succès daté d'avant l'inscription (reprise de données) compte 0 jour. ROLLUP : la ligne de groupe NULL est le total ; sans
// activé, elle est rendue quand même, à NULL.
async function medians(period: Period): Promise<StudentFunnelReport["medianActivationDays"]> {
  const { rows } = await sql<{ grp: FunnelGroup | null; days: number | null }>`
    ${facts(period)}
    SELECT CASE f.channel WHEN 'standard' THEN 'alone' WHEN 'none' THEN 'none' ELSE 'classroom' END AS grp,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY GREATEST(0, EXTRACT(EPOCH FROM (f.first_pass_at - f.created_at))) / 86400.0) AS days
      FROM f WHERE f.first_pass_at IS NOT NULL GROUP BY ROLLUP (1)`.execute(db())
  return Object.fromEntries(rows.flatMap(({ grp, days }) => (days === null ? [] : [[grp ?? "total", days]])))
}

async function revenue({ from, to }: Period, today: CalendarDate): Promise<FunnelRevenue> {
  const activated = sql`c.activated_at >= ${from} AND c.activated_at < ${to}`
  const { rows } = await sql<Omit<FunnelRevenue, "betaOpen">>`
    SELECT COUNT(*) FILTER (WHERE ${activated}) AS "activatedCards",
           COALESCE(SUM(c.price_xof) FILTER (WHERE ${activated}), 0) AS "amountXof",
           COUNT(DISTINCT c.student_id) FILTER (WHERE c.valid_until >= ${today} AND u.anonymized_at IS NULL) AS "subscribedStudents"
      FROM billing_activation_cards c LEFT JOIN users u ON u.id = c.student_id WHERE c.state = 'activated'`.execute(db())
  const [row] = rows
  if (!row) throw new Error("revenu sans ligne")
  return { ...row, betaOpen: Offer.BETA_ENDS_ON === null || today < Offer.BETA_ENDS_ON }
}
