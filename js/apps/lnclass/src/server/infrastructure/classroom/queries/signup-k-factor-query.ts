import { db, sql } from "@lnclass/db"

const SOURCES = { qr: "qr", student_invite: "studentInvite", teacher_link: "teacherLink", code: "code", cold: "cold" } as const
const LIMIT = 20

type Counts = { signups: number } & Record<(typeof SOURCES)[keyof typeof SOURCES], number>
/** k = (qr + studentInvite) ÷ inscrits, null sans inscrit ; schoolName : l'établissement d'une ligne de classe, null sinon. */
export type SignupKFactorLine = Counts & { name: string | null; schoolName: string | null; k: number | null }
/** since : la première attribution de toute la base. */
export type SignupKFactorResult = {
  total: SignupKFactorLine
  schools: SignupKFactorLine[]
  schoolsMore: number
  classrooms: SignupKFactorLine[]
  classroomsMore: number
  since: Date | null
}
type Row = Counts & { classroomName: string; schoolId: number; schoolName: string }

/** Le k-factor élève de la période, par classe et par établissement : des agrégats, jamais un nom d'élève. Deux requêtes. */
export class SignupKFactorQuery {
  static readonly SOURCES = Object.keys(SOURCES)
  static readonly LIMIT = LIMIT

  /** La période est [from, to). */
  async call({ from, to }: { from: Date; to: Date }): Promise<SignupKFactorResult> {
    const counts = Object.entries(SOURCES).map(
      ([source, name]) => sql`COUNT(*) FILTER (WHERE a.source = ${sql.lit(source)}) AS ${sql.ref(name)}`,
    )
    const { rows } = await sql<Row>`
      SELECT c.name AS "classroomName", s.id AS "schoolId", s.name AS "schoolName", COUNT(*) AS signups, ${sql.join(counts)}
        FROM signup_attributions a
        JOIN users u ON u.id = a.student_id AND u.anonymized_at IS NULL
        JOIN classrooms c ON c.id = a.classroom_id
        JOIN schools s ON s.id = c.school_id
       WHERE a.created_at >= ${from} AND a.created_at < ${to}
       GROUP BY c.id, c.name, s.id, s.name`.execute(db())
    const [classrooms, classroomsMore] = capped(rows.map((row) => line([row], row.classroomName, row.schoolName)))
    const [schools, schoolsMore] = capped(
      [...Map.groupBy(rows, (row) => row.schoolId).values()].map((group) => line(group, group[0]?.schoolName ?? null)),
    )
    const { since } = await db()
      .selectFrom("signup_attributions")
      .select((eb) => eb.fn.min("created_at").as("since"))
      .executeTakeFirstOrThrow()
    return { total: line(rows, null), schools, schoolsMore, classrooms, classroomsMore, since }
  }
}

function line(rows: readonly Counts[], name: string | null, schoolName: string | null = null): SignupKFactorLine {
  const total: Counts = { signups: 0, qr: 0, studentInvite: 0, teacherLink: 0, code: 0, cold: 0 }
  for (const row of rows) {
    total.signups += row.signups
    for (const source of Object.values(SOURCES)) total[source] += row[source]
  }
  return { name, schoolName, ...total, k: total.signups === 0 ? null : (total.qr + total.studentInvite) / total.signups }
}

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** Les lignes les plus fournies, puis par nom, et le nombre de celles que la limite écarte. */
function capped(lines: SignupKFactorLine[]): [lines: SignupKFactorLine[], more: number] {
  const sorted = lines.sort((a, b) => b.signups - a.signups || byName(a.name ?? "", b.name ?? ""))
  return [sorted.slice(0, LIMIT), Math.max(sorted.length - LIMIT, 0)]
}
