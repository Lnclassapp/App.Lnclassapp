import { db, sql } from "@lnclass/db"
import { ViralCoefficient } from "@lnclass/domain/identity/entities/viral-coefficient"
import { isUnattached } from "#server/infrastructure/shared/unattached.ts"

const TOP = 5
const LEADERBOARD = 10

type Period = { from: Date; to: Date }
export type GrowthReferrer = { name: string; schoolName: string | null; referralsCount: number }
export type GrowthSchoolRow = { publicId: string; name: string; drenaName: string; teachersCount: number }
export type GrowthPendingRow = { schoolPublicId: string; schoolName: string; createdAt: Date }

/** linkSignups : parrainages par lien seulement ; la conversion par partage ne compte pas ceux d'un garant (m7). */
export type GrowthMetricsFields = {
  shares: number
  teacherSignups: number
  referredSignups: number
  linkSignups: number
  viral: ViralCoefficient
  viralCycleDays: number | null
  topReferrers: GrowthReferrer[]
  studentsJoined: number
  activeTeachers: number
  schoolsLeaderboard: GrowthSchoolRow[]
  pendingCount: number
  oldestPending: GrowthPendingRow[]
}

export class GrowthMetricsQueryRow {
  readonly shares: number
  readonly teacherSignups: number
  readonly referredSignups: number
  readonly linkSignups: number
  readonly viral: ViralCoefficient
  readonly viralCycleDays: number | null
  readonly topReferrers: readonly GrowthReferrer[]
  readonly studentsJoined: number
  readonly activeTeachers: number
  readonly schoolsLeaderboard: readonly GrowthSchoolRow[]
  readonly pendingCount: number
  readonly oldestPending: readonly GrowthPendingRow[]

  constructor(fields: GrowthMetricsFields) {
    this.shares = fields.shares
    this.teacherSignups = fields.teacherSignups
    this.referredSignups = fields.referredSignups
    this.linkSignups = fields.linkSignups
    this.viral = fields.viral
    this.viralCycleDays = fields.viralCycleDays
    this.topReferrers = fields.topReferrers
    this.studentsJoined = fields.studentsJoined
    this.activeTeachers = fields.activeTeachers
    this.schoolsLeaderboard = fields.schoolsLeaderboard
    this.pendingCount = fields.pendingCount
    this.oldestPending = fields.oldestPending
  }

  get conversionRate(): number | null {
    return this.shares === 0 ? null : this.linkSignups / this.shares
  }

  get studentsPerTeacher(): number | null {
    return this.activeTeachers === 0 ? null : this.studentsJoined / this.activeTeachers
  }
}

type Counters = Omit<GrowthMetricsFields, "viral" | "topReferrers" | "schoolsLeaderboard" | "oldestPending"> & {
  cohortShares: number
  cohortReferees: number
}

/** Les indicateurs de croissance d'une période, en quatre requêtes. */
export class GrowthMetricsQuery {
  static readonly TOP = TOP
  static readonly LEADERBOARD = LEADERBOARD

  async call(period: Period): Promise<GrowthMetricsQueryRow> {
    const { cohortShares, cohortReferees, ...counts } = await counters(period)
    return new GrowthMetricsQueryRow({
      ...counts,
      viral: new ViralCoefficient({ cohortSize: counts.teacherSignups, shares: cohortShares, referees: cohortReferees }),
      topReferrers: await topReferrers(period),
      schoolsLeaderboard: await schoolsLeaderboard(),
      oldestPending: await oldestPending(),
    })
  }
}

/**
 * Une seule lecture pour tous les compteurs : des sous-requêtes scalaires, chacune sur son index. Un compte supprimé sur
 * demande ne compte plus parmi les élèves arrivés, son adhésion close restant en base (ADR-0036, amendement 2).
 */
async function counters({ from, to }: Period): Promise<Counters> {
  const inPeriod = sql`created_at >= ${from} AND created_at < ${to}`
  // Un compte en attente ou refusé n'est pas (encore) un enseignant : ni inscription, ni cohorte (m7). Rattaché depuis, il l'est.
  const cohort = sql`u.role = 'teacher' AND u.created_at >= ${from} AND u.created_at < ${to}
    AND NOT (${isUnattached("u.id")}
      AND EXISTS (SELECT 1 FROM school_join_requests j WHERE j.teacher_id = u.id AND j.status <> 'approved'))`
  const { rows } = await sql<Counters>`
    SELECT
      (SELECT COUNT(*) FROM referral_shares WHERE ${inPeriod}) AS shares,
      (SELECT COUNT(*) FROM users u WHERE ${cohort}) AS "teacherSignups",
      (SELECT COUNT(*) FROM referrals WHERE ${inPeriod}) AS "referredSignups",
      (SELECT COUNT(*) FROM referrals WHERE source = 'link' AND ${inPeriod}) AS "linkSignups",
      (SELECT COUNT(*) FROM referral_shares s JOIN users u ON u.id = s.user_id WHERE ${cohort}) AS "cohortShares",
      (SELECT COUNT(*) FROM referrals r JOIN users u ON u.id = r.referrer_id WHERE r.source = 'link' AND ${cohort}) AS "cohortReferees",
      (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (e.created_at - p.created_at)) / 86400.0)
         FROM referrals r JOIN users p ON p.id = r.referrer_id JOIN users e ON e.id = r.referee_id
        WHERE r.created_at >= ${from} AND r.created_at < ${to}) AS "viralCycleDays",
      (SELECT COUNT(DISTINCT cs.student_id) FROM classroom_students cs JOIN users u ON u.id = cs.student_id
        WHERE cs.joined_at >= ${from} AND cs.joined_at < ${to} AND u.anonymized_at IS NULL) AS "studentsJoined",
      (SELECT COUNT(DISTINCT teacher_id) FROM teacher_schools WHERE "primary") AS "activeTeachers",
      (SELECT COUNT(*) FROM school_join_requests WHERE status = 'pending' AND ${isUnattached("school_join_requests.teacher_id")}) AS "pendingCount"`.execute(
    db(),
  )
  const [row] = rows
  if (!row) throw new Error("compteurs de croissance sans ligne")
  return row
}

async function topReferrers({ from, to }: Period): Promise<GrowthReferrer[]> {
  const { rows } = await sql<GrowthReferrer>`
    SELECT users.first_name || ' ' || users.last_name AS name, schools.name AS "schoolName", COUNT(*) AS "referralsCount"
      FROM referrals JOIN users ON users.id = referrals.referrer_id
      LEFT JOIN teacher_schools ON teacher_schools.teacher_id = referrals.referrer_id AND teacher_schools."primary"
      LEFT JOIN schools ON schools.id = teacher_schools.school_id
     WHERE referrals.created_at >= ${from} AND referrals.created_at < ${to}
     GROUP BY referrals.referrer_id, users.first_name, users.last_name, schools.name
     ORDER BY COUNT(*) DESC, users.last_name, users.first_name LIMIT ${TOP}`.execute(db())
  return rows
}

async function schoolsLeaderboard(): Promise<GrowthSchoolRow[]> {
  const { rows } = await sql<GrowthSchoolRow>`
    SELECT schools.public_id AS "publicId", schools.name, drenas.name AS "drenaName", COUNT(*) AS "teachersCount"
      FROM teacher_schools JOIN schools ON schools.id = teacher_schools.school_id JOIN drenas ON drenas.id = schools.drena_id
     WHERE teacher_schools."primary" AND schools.status = 'active'
     GROUP BY schools.id, schools.public_id, schools.name, drenas.name
     ORDER BY COUNT(*) DESC, schools.name LIMIT ${LEADERBOARD}`.execute(db())
  return rows
}

const oldestPending = (): Promise<GrowthPendingRow[]> =>
  db()
    .selectFrom("school_join_requests as request")
    .innerJoin("schools", "schools.id", "request.school_id")
    .where("request.status", "=", "pending")
    .where(isUnattached("request.teacher_id"))
    .orderBy("request.created_at")
    .orderBy("request.id")
    .limit(TOP)
    .select(["schools.public_id as schoolPublicId", "schools.name as schoolName", "request.created_at as createdAt"])
    .execute()
