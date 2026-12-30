import { db, sql } from "@lnclass/db"
import { Event, type EventProperties, type EventRole } from "@lnclass/domain/analytics/entities/event"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import type { EventLogPort } from "@lnclass/domain/analytics/ports/event-log-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { RawBuilder } from "kysely"
import { EventLogRepository } from "../repositories/event-log-repository.ts"
import { RollupDailyActives } from "./rollup-daily-actives.ts"
import { RollupDailyCounts } from "./rollup-daily-counts.ts"
import { RollupWeeklyActives } from "./rollup-weekly-actives.ts"

type Fragment = RawBuilder<unknown>
type Page = { after: number; limit: number; cutoff: string | null }
/** Colonnes communes à toutes les requêtes ; `id` est le curseur. */
type Row = { id: number; at: Date; user_id: number | null; role: EventRole | null; school_id: number | null; classroom_id: number | null }
type Extra = Partial<Pick<Row, "at" | "user_id" | "role" | "classroom_id">> & {
  dedupKey?: string
  visitorId?: string | null
  properties?: EventProperties
}
type Batch = { size: number; lastId: number; events: Event[] }
type Source = { key: string; keyless: Event["name"] | null; read: (page: Page) => Promise<Batch> }

export type BackfillResult = { written: number; rows: number; days: CalendarDate[]; lastIds: Record<string, number> }
export type BackfillInput = {
  /** Clés de sources (défaut : toutes). */
  only?: readonly string[] | null
  /** { clé : dernier id traité }, pour reprendre. */
  after?: Readonly<Record<string, number>>
  /** Agrège les jours repris. */
  rollup?: boolean
  onBatch?: (key: string, lastId: number, written: number) => void
}

/**
 * Reprend l'historique des tables métier dans analytics_events (backfilled), par lots, avec les mêmes dedup_key que les use cases : un fait déjà
 * journalisé en direct, ou par une reprise précédente, n'est jamais doublé.
 *
 * Non repris faute de source : signup_started, app_opened, pwa_installed, push_opened, invite_opened. Les faits sans clé (login_succeeded,
 * share_clicked, visit_landed) ne sont repris qu'avant le premier événement direct du même nom, et une seule fois (même utilisateur, même instant).
 */
export class BackfillEvents {
  static readonly BATCH_SIZE = 5_000
  readonly #batchSize: number
  readonly #eventLog: EventLogPort

  constructor({
    batchSize = BackfillEvents.BATCH_SIZE,
    eventLog = new EventLogRepository(),
  }: { batchSize?: number; eventLog?: EventLogPort } = {}) {
    this.#batchSize = batchSize
    this.#eventLog = eventLog
  }

  get sourceKeys(): string[] {
    return SOURCES.map((source) => source.key)
  }

  async call({ only = null, after = {}, rollup = false, onBatch }: BackfillInput = {}): Promise<BackfillResult> {
    const days = new Set<CalendarDate>()
    const lastIds: Record<string, number> = {}
    let written = 0
    let rows = 0
    for (const source of SOURCES.filter(({ key }) => only === null || only.includes(key))) {
      const cutoff = source.keyless === null ? null : await firstLiveAt(source.keyless)
      let cursor = after[source.key] ?? 0
      for (;;) {
        const batch = await source.read({ after: cursor, limit: this.#batchSize, cutoff })
        if (batch.size === 0) break
        written += await this.#eventLog.recordMany({ events: batch.events })
        rows += batch.size
        for (const event of batch.events) days.add(event.occurredOn)
        cursor = batch.lastId
        lastIds[source.key] = cursor
        onBatch?.(source.key, cursor, written)
        if (batch.size < this.#batchSize) break
      }
    }
    const sorted = [...days].sort()
    if (rollup) await this.rollUp(sorted)
    return { written, rows, days: sorted, lastIds }
  }

  /** Le cumul nocturne, rejoué pour chaque jour repris (le jour est remplacé : sans risque de doublon). */
  async rollUp(days: readonly CalendarDate[]): Promise<void> {
    for (const day of [...days].sort()) {
      await new RollupDailyCounts().call({ day })
      await new RollupWeeklyActives().call({ weeks: [SchoolWeek.containing(day)] })
      await new RollupDailyActives().call({ day })
    }
  }
}

/** En texte : une Date de JavaScript perdrait les microsecondes de la base. */
async function firstLiveAt(name: string): Promise<string | null> {
  const { rows } = await sql<{ at: string | null }>`
    SELECT MIN(occurred_at)::text AS at FROM analytics_events WHERE name = ${name} AND NOT backfilled`.execute(db())
  return rows[0]?.at ?? null
}

function event(name: Event["name"], row: Row, { dedupKey, visitorId = null, properties = {}, ...given }: Extra = {}): Event {
  const context = { ...row, ...given }
  return new Event({
    name,
    occurredAt: context.at,
    userId: context.user_id,
    visitorId,
    role: context.role,
    schoolId: context.school_id,
    classroomId: context.classroom_id,
    dedupKey: dedupKey ?? null,
    properties: Object.fromEntries(Object.entries(properties).filter(([, value]) => value !== null)),
    backfilled: true,
  })
}

/** Même événement que le direct, marqué repris ; `classroom: false` : hors de toute classe. */
function activeDay(row: Row, { classroom = true }: { classroom?: boolean } = {}): Event {
  if (row.user_id === null || row.role === null) throw new Error("active_day sans compte")
  const live = Event.activeDay({ userId: row.user_id, role: row.role, schoolId: row.school_id, at: row.at })
  return event("active_day", row, { dedupKey: live.dedupKey ?? "", classroom_id: classroom ? row.classroom_id : null })
}

const referral = (row: Row, source: string, inviterRole: string): Event =>
  event("referral_signup", row, { dedupKey: `referral:${row.user_id}`, properties: { source, inviter_role: inviterRole } })

function source<R extends { id: number }>(
  key: string,
  query: (page: Page) => RawBuilder<R>,
  build: (row: R) => Event[],
  keyless: Event["name"] | null = null,
): Source {
  const read = async (page: Page) => {
    const { rows } = await query(page).execute(db())
    return { size: rows.length, lastId: rows.at(-1)?.id ?? page.after, events: rows.flatMap(build) }
  }
  return { key, keyless, read }
}

/** Classe et établissement de l'élève (classe principale), établissement de l'enseignant ou de la direction. */
const context = (user: string): Fragment => sql`
  LEFT JOIN LATERAL (
    SELECT cs.classroom_id, c.school_id FROM classroom_students cs JOIN classrooms c ON c.id = cs.classroom_id
    WHERE cs.student_id = ${sql.ref(user)} ORDER BY cs.primary DESC, cs.joined_at, cs.id LIMIT 1
  ) sctx ON true
  LEFT JOIN LATERAL (
    SELECT ss.school_id FROM school_staffs ss WHERE ss.user_id = ${sql.ref(user)} ORDER BY (ss.archived_at IS NULL) DESC, ss.id LIMIT 1
  ) tctx ON true`
const SCHOOL = sql`COALESCE(sctx.school_id, tctx.school_id)`

/** Un compte supprimé sur demande ne revient jamais dans le journal par la reprise (ADR événements d'usage v2 §5). */
const notAnonymized = (column: string): Fragment =>
  sql`NOT EXISTS (SELECT 1 FROM users x WHERE x.id = ${sql.ref(column)} AND x.anonymized_at IS NOT NULL)`

const beforeCutoff = (column: string, cutoff: string | null): Fragment =>
  sql`(${cutoff}::timestamp IS NULL OR ${sql.ref(column)} < ${cutoff}::timestamp)`

/** Déjà repris : même nom, même utilisateur, même instant. À la milliseconde, la précision de Node ; Rails garde les microsecondes. */
const notTakenBack = (name: Event["name"], at: string, user: string, extra: Fragment = sql``): Fragment => sql`
  NOT EXISTS (SELECT 1 FROM analytics_events e WHERE e.name = ${name} AND e.backfilled AND e.occurred_on = ${sql.ref(at)}::date
              AND e.user_id IS NOT DISTINCT FROM ${sql.ref(user)}
              AND date_trunc('milliseconds', e.occurred_at) = date_trunc('milliseconds', ${sql.ref(at)}) ${extra})`

type SignupRow = Row & { source: string; campaign: string | null; visitor_id: string | null; flow: string | null }
type SessionRow = Row & { public_id: string; exercise_id: number; assigned: boolean }
type CardRow = {
  id: number
  activated_at: Date | null
  cancelled_at: Date | null
  student_id: number | null
  cancelled_by_id: number | null
  school_id: number | null
  public_id: string
  price_xof: number
}

function cardEvents(row: CardRow): Event[] {
  if (row.activated_at === null) return []
  const properties = { price_xof: row.price_xof }
  const base = { id: row.id, school_id: row.school_id, classroom_id: null }
  const on = { ...base, at: row.activated_at, user_id: row.student_id, role: "student" as const }
  const events = [event("card_activated", on, { dedupKey: `card:${row.public_id}:on`, properties })]
  if (row.cancelled_at !== null) {
    const off = { ...base, at: row.cancelled_at, user_id: row.cancelled_by_id, role: "team" as const }
    events.push(event("card_cancelled", off, { dedupKey: `card:${row.public_id}:off`, properties }))
  }
  return events
}

const SOURCES: readonly Source[] = [
  source(
    "users",
    ({ after, limit }) => sql<SignupRow>`
      SELECT u.id, u.created_at AS at, u.id AS user_id, u.role, ${SCHOOL} AS school_id, sctx.classroom_id,
             COALESCE(u.origin_source, 'direct') AS source, u.origin_campaign AS campaign, u.origin_visitor_id AS visitor_id, sa.source AS flow
      FROM users u ${context("u.id")}
      LEFT JOIN LATERAL (SELECT source FROM signup_attributions WHERE student_id = u.id ORDER BY id LIMIT 1) sa ON true
      WHERE u.role IN ('student', 'teacher') AND u.anonymized_at IS NULL AND u.id > ${after} ORDER BY u.id LIMIT ${limit}`,
    (row) => [
      event("signup_completed", row, {
        dedupKey: `user:${row.user_id}`,
        visitorId: row.visitor_id,
        properties: { source: row.source, campaign: row.campaign, flow: row.flow },
      }),
    ],
  ),
  source(
    "classroom_students",
    ({ after, limit }) => sql<Row & { joined_via: string }>`
      SELECT cs.id, cs.joined_at AS at, cs.student_id AS user_id, 'student' AS role, c.school_id, cs.classroom_id, cs.joined_via
      FROM classroom_students cs JOIN classrooms c ON c.id = cs.classroom_id
      WHERE cs.id > ${after} AND ${notAnonymized("cs.student_id")} ORDER BY cs.id LIMIT ${limit}`,
    (row) => [
      event("classroom_joined", row, { dedupKey: `join:${row.user_id}:${row.classroom_id}`, properties: { source: row.joined_via } }),
    ],
  ),
  source(
    "login_attempts",
    ({ after, limit, cutoff }) => sql<Row>`
      SELECT la.id, la.created_at AS at, la.user_id, u.role, ${SCHOOL} AS school_id, sctx.classroom_id
      FROM login_attempts la JOIN users u ON u.id = la.user_id ${context("u.id")}
      WHERE la.succeeded AND la.kind = 'pin' AND la.id > ${after} AND ${beforeCutoff("la.created_at", cutoff)}
        AND ${notTakenBack("login_succeeded", "la.created_at", "la.user_id")}
      ORDER BY la.id LIMIT ${limit}`,
    (row) => [event("login_succeeded", row, { properties: { kind: "pin" } })],
    "login_succeeded",
  ),
  source(
    "essential_reads",
    ({ after, limit }) => sql<Row & { essential_id: number; course_id: number }>`
      SELECT er.id, er.first_read_at AS at, er.student_id AS user_id, 'student' AS role, c.school_id, NULL AS classroom_id,
             er.essential_id, e.course_id
      FROM essential_reads er JOIN essentials e ON e.id = er.essential_id
      LEFT JOIN LATERAL (SELECT cl.school_id FROM classroom_students cs JOIN classrooms cl ON cl.id = cs.classroom_id
                         WHERE cs.student_id = er.student_id ORDER BY cs.primary DESC, cs.joined_at, cs.id LIMIT 1) c ON true
      WHERE er.id > ${after} ORDER BY er.id LIMIT ${limit}`,
    (row) => [
      event("lesson_read", row, { dedupKey: `read:${row.user_id}:${row.essential_id}`, properties: { course_id: row.course_id } }),
      activeDay(row, { classroom: false }),
    ],
  ),
  source(
    "session_starts",
    ({ after, limit }) => sql<SessionRow & { kind: string }>`
      SELECT s.id, s.started_at AS at, s.student_id AS user_id, 'student' AS role, sctx.school_id, sctx.classroom_id,
             s.public_id, s.exercise_id, s.kind, (s.classroom_assignment_id IS NOT NULL) AS assigned
      FROM exercise_sessions s ${context("s.student_id")}
      WHERE s.id > ${after} ORDER BY s.id LIMIT ${limit}`,
    (row) => [
      event("exercise_started", row, {
        dedupKey: `start:${row.public_id}`,
        properties: { exercise_id: row.exercise_id, assigned: row.assigned, kind: row.kind },
      }),
    ],
  ),
  source(
    "session_completions",
    ({ after, limit }) => sql<SessionRow & { score_percent: number | null; duration_s: number }>`
      SELECT s.id, s.completed_at AS at, s.student_id AS user_id, 'student' AS role, sctx.school_id, sctx.classroom_id,
             s.public_id, s.exercise_id, s.score_percent, (s.classroom_assignment_id IS NOT NULL) AS assigned,
             GREATEST(EXTRACT(EPOCH FROM (s.completed_at - s.started_at))::int, 0) AS duration_s
      FROM exercise_sessions s ${context("s.student_id")}
      WHERE s.status = 'completed' AND s.completed_at IS NOT NULL AND s.id > ${after} ORDER BY s.id LIMIT ${limit}`,
    (row) => [
      event("exercise_completed", row, {
        dedupKey: `done:${row.public_id}`,
        properties: { exercise_id: row.exercise_id, score: row.score_percent ?? 0, duration_s: row.duration_s, assigned: row.assigned },
      }),
      activeDay(row),
    ],
  ),
  source(
    "classrooms",
    ({ after, limit }) => sql<Row & { level: string }>`
      SELECT c.id, c.created_at AS at, NULL::bigint AS user_id, NULL AS role, c.school_id, c.id AS classroom_id, l.slug AS level
      FROM classrooms c JOIN levels l ON l.id = c.level_id WHERE c.id > ${after} ORDER BY c.id LIMIT ${limit}`,
    (row) => [event("class_created", row, { dedupKey: `class:${row.id}`, properties: { level: row.level } })],
  ),
  // Un envoi = un fait par classe : le groupe se lit d'un bloc (curseur sur son plus petit id).
  source(
    "assignments",
    ({ after, limit }) => sql<Row & { batch: string; exercises: number }>`
      SELECT MIN(a.id) AS id, MIN(a.assigned_at) AS at, MIN(a.assigned_by_id) AS user_id, MIN(u.role) AS role,
             MIN(c.school_id) AS school_id, a.classroom_id, MIN(COALESCE(a.batch_public_id, a.public_id)) AS batch, COUNT(*) AS exercises
      FROM classroom_assignments a JOIN classrooms c ON c.id = a.classroom_id JOIN users u ON u.id = a.assigned_by_id
      WHERE ${notAnonymized("a.assigned_by_id")}
      GROUP BY COALESCE(a.batch_public_id, a.public_id), a.classroom_id
      HAVING MIN(a.id) > ${after} ORDER BY MIN(a.id) LIMIT ${limit}`,
    (row) => {
      const dedupKey = `assign:${row.batch}:${row.classroom_id}`
      const created = event("assignment_created", row, { dedupKey, properties: { exercises: row.exercises } })
      return row.role === "teacher" ? [created, activeDay(row, { classroom: false })] : [created]
    },
  ),
  source(
    "referrals",
    ({ after, limit }) => sql<Row & { source: string; inviter_role: string }>`
      SELECT r.id, r.created_at AS at, r.referee_id AS user_id, u.role, r.school_id, NULL AS classroom_id, r.source, ru.role AS inviter_role
      FROM referrals r JOIN users u ON u.id = r.referee_id JOIN users ru ON ru.id = r.referrer_id
      WHERE r.id > ${after} AND ${notAnonymized("r.referee_id")} ORDER BY r.id LIMIT ${limit}`,
    (row) => [referral(row, row.source, row.inviter_role)],
  ),
  source(
    "student_invites",
    ({ after, limit }) => sql<Row>`
      SELECT sa.id, sa.created_at AS at, sa.student_id AS user_id, 'student' AS role, c.school_id, sa.classroom_id
      FROM signup_attributions sa JOIN classrooms c ON c.id = sa.classroom_id
      WHERE sa.inviter_id IS NOT NULL AND sa.id > ${after} AND ${notAnonymized("sa.student_id")} AND ${notAnonymized("sa.inviter_id")}
      ORDER BY sa.id LIMIT ${limit}`,
    (row) => [referral(row, "student_invite", "student")],
  ),
  source(
    "referral_shares",
    ({ after, limit, cutoff }) => sql<Row & { channel: string }>`
      SELECT rs.id, rs.created_at AS at, rs.user_id, 'teacher' AS role, tctx.school_id, NULL AS classroom_id, rs.channel
      FROM referral_shares rs
      LEFT JOIN LATERAL (SELECT ss.school_id FROM school_staffs ss WHERE ss.user_id = rs.user_id
                         ORDER BY (ss.archived_at IS NULL) DESC, ss.id LIMIT 1) tctx ON true
      WHERE rs.id > ${after} AND ${notAnonymized("rs.user_id")} AND ${beforeCutoff("rs.created_at", cutoff)}
        AND ${notTakenBack("share_clicked", "rs.created_at", "rs.user_id")}
      ORDER BY rs.id LIMIT ${limit}`,
    (row) => [event("share_clicked", row, { properties: { channel: row.channel } })],
    "share_clicked",
  ),
  source(
    "cards",
    ({ after, limit }) => sql<CardRow>`
      SELECT k.id, k.activated_at, k.cancelled_at, k.student_id, k.cancelled_by_id, k.school_id, k.public_id, k.price_xof
      FROM billing_activation_cards k
      WHERE (k.activated_at IS NOT NULL OR k.cancelled_at IS NOT NULL) AND k.id > ${after} AND ${notAnonymized("k.student_id")}
      ORDER BY k.id LIMIT ${limit}`,
    cardEvents,
  ),
  source(
    "remittances",
    ({ after, limit }) => sql<Row & { amount_xof: number }>`
      SELECT b.id, b.created_at AS at, b.recorded_by_id AS user_id, 'team' AS role, NULL AS school_id, NULL AS classroom_id, b.amount_xof
      FROM billing_remittances b WHERE b.id > ${after} ORDER BY b.id LIMIT ${limit}`,
    (row) => [event("remittance_recorded", row, { dedupKey: `remit:${row.id}`, properties: { amount_xof: row.amount_xof } })],
  ),
  source(
    "push_deliveries",
    ({ after, limit }) => sql<Row & { motive: string }>`
      SELECT d.id, d.sent_at AS at, d.user_id, 'student' AS role, NULL AS school_id, NULL AS classroom_id, d.motive
      FROM push_deliveries d WHERE d.status = 'delivered' AND d.id > ${after} AND NOT EXISTS (
        -- Des exercices annoncés ensemble, une ligne chacun au même instant : une seule notification.
        SELECT 1 FROM push_deliveries g WHERE d.motive = 'assignment_new' AND g.motive = d.motive AND g.status = d.status
          AND g.user_id = d.user_id AND g.sent_at = d.sent_at AND g.id < d.id)
      ORDER BY d.id LIMIT ${limit}`,
    (row) => [event("push_sent", row, { dedupKey: `push:${row.id}`, properties: { motive: row.motive } })],
  ),
  source(
    "growth_visits",
    ({ after, limit, cutoff }) => sql<Row & { source: string; campaign: string | null }>`
      SELECT v.id, v.created_at AS at, v.student_id AS user_id, CASE WHEN v.student_id IS NULL THEN NULL ELSE 'student' END AS role,
             NULL AS school_id, NULL AS classroom_id, v.source, v.campaign
      FROM growth_visits v
      WHERE v.id > ${after} AND (v.student_id IS NULL OR ${notAnonymized("v.student_id")}) AND ${beforeCutoff("v.created_at", cutoff)}
        AND ${notTakenBack("visit_landed", "v.created_at", "v.student_id", sql`AND e.properties->>'source' = v.source`)}
      ORDER BY v.id LIMIT ${limit}`,
    (row) => [event("visit_landed", row, { properties: { source: row.source, campaign: row.campaign } })],
    "visit_landed",
  ),
]
