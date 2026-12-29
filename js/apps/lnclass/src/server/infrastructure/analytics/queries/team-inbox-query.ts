import { db, sql } from "@lnclass/db"
import { CockpitRules } from "@lnclass/domain/analytics/entities/cockpit-rules"
import { InboxItem, type InboxItemKind } from "@lnclass/domain/analytics/entities/inbox-item"
import type { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import type { TeamInboxReadPort } from "@lnclass/domain/analytics/ports/team-inbox-read-port"
import { type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"
import { isUnattached } from "#server/infrastructure/shared/unattached.ts"
import { SchoolHealthQuery } from "./school-health-query.ts"

type Person = { reference: string; first_name: string | null; last_name: string | null }

/** L'accueil de l'équipe : ce qui attend, et les chiffres du jour. */
export class TeamInboxQuery implements TeamInboxReadPort {
  /** Une requête par sorte demandée, du plus ancien au plus récent ; `kinds` : les sortes que le lecteur a le droit de traiter. */
  async pendingItems({ limit, kinds = InboxItem.KINDS }: { limit: number; kinds?: readonly InboxItemKind[] }): Promise<InboxItem[]> {
    const items: InboxItem[] = []
    for (const kind of InboxItem.KINDS.filter((known) => kinds.includes(known))) items.push(...(await READERS[kind](limit)))
    return InboxItem.oldestFirst(items).slice(0, limit)
  }

  async signupsOn({ date }: { date: CalendarDate }): Promise<number> {
    const { count } = await db()
      .selectFrom("analytics_events")
      .where("name", "=", "signup_completed")
      .where("occurred_on", "=", date)
      .select(({ fn }) => fn.countAll<number>().as("count"))
      .executeTakeFirstOrThrow()
    return count
  }

  /** null sans aucun élève : « pas de donnée », jamais 0. */
  async learnersBetween({ from, to }: { from: CalendarDate; to: CalendarDate }): Promise<number | null> {
    const { count } = await db()
      .selectFrom("analytics_events")
      .where("name", "=", CockpitRules.LEARNER_EVENT)
      .where("role", "=", "student")
      .where("occurred_on", ">=", from)
      .where("occurred_on", "<=", to)
      .select(({ fn }) => fn.count<number>("user_id").distinct().as("count"))
      .executeTakeFirstOrThrow()
    return count === 0 ? null : count
  }

  async atRiskSchoolsCount({ week }: { week: SchoolWeek }): Promise<number> {
    const rows = await new SchoolHealthQuery().call({ week })
    return rows.filter((row) => row.trend.status === "at_risk").length
  }
}

const fullName = ({ first_name, last_name }: Person): string => `${first_name ?? ""} ${last_name ?? ""}`

const READERS: Readonly<Record<InboxItemKind, (limit: number) => Promise<InboxItem[]>>> = {
  /** Un message signalé plusieurs fois : une ligne, datée du premier signalement. */
  async study_room_report(limit) {
    const { rows } = await sql<Person & { guest_name: string | null; since: Date }>`
      SELECT p.public_id AS reference, u.first_name, u.last_name, i.guest_name, MIN(r.created_at) AS since
      FROM study_room_reports r JOIN study_room_posts p ON p.id = r.study_room_post_id
      LEFT JOIN users u ON u.id = p.author_id
      LEFT JOIN private_study_room_invitations i ON i.id = p.author_invitation_id
      WHERE r.resolved_at IS NULL
      GROUP BY p.id, p.public_id, u.first_name, u.last_name, i.guest_name
      ORDER BY MIN(r.created_at) LIMIT ${limit}`.execute(db())
    return rows.map((row) => {
      const account = row.first_name === null ? (row.guest_name ?? "") : fullName(row)
      return new InboxItem({ kind: "study_room_report", reference: row.reference, account, since: row.since })
    })
  },

  async pending_teacher(limit) {
    const rows = await db()
      .selectFrom("school_join_requests as r")
      .innerJoin("users as u", "u.id", "r.teacher_id")
      .innerJoin("schools as s", "s.id", "r.school_id")
      .where("r.status", "=", "pending")
      .where(isUnattached("r.teacher_id"))
      .orderBy("r.created_at")
      .orderBy("r.id")
      .limit(limit)
      .select(["s.public_id as reference", "u.first_name", "u.last_name", "s.name as school", "r.created_at as since"])
      .execute()
    return rows.map((row) => {
      const account = `${fullName(row)} · ${row.school}`
      return new InboxItem({ kind: "pending_teacher", reference: row.reference, account, since: row.since })
    })
  },

  async deletion_request(limit) {
    const rows = await db()
      .selectFrom("account_deletion_requests as d")
      .innerJoin("users as u", "u.id", "d.user_id")
      .where("d.status", "=", "pending")
      .orderBy("d.requested_on")
      .orderBy("d.id")
      .limit(limit)
      .select(["u.public_id as reference", "u.first_name", "u.last_name", "d.requested_on"])
      .execute()
    return rows.map((row) => {
      const since = startOfDay(row.requested_on)
      return new InboxItem({ kind: "deletion_request", reference: row.reference, account: fullName(row), since })
    })
  },
}
