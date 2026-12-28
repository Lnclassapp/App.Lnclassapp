import { db, sql } from "@lnclass/db"
import { compareText } from "@lnclass/domain/school/entities/ruby-text"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type MaterialTag, TeacherMaterialsQuery } from "#server/infrastructure/identity/queries/teacher-materials-query.ts"
import { anyId, currentSchoolYear, fullName, sumOf } from "./sql.ts"

/** linkToken : le jeton du lien /c/<jeton> (ADR-0085 §4.1), que l'équipe copie. */
export type SchoolDetailClassroomRow = {
  publicId: string
  name: string
  linkToken: string
  studentsCount: number
  teacherNames: string[]
  status: string
}
/**
 * classrooms : les actives ; archived : les archivées visibles (7 jours, ou toutes si on les demande), en fin de niveau ; hiddenCount :
 * celles qui restent masquées. studentsCount, teachersCount : les actives seules, pour la confirmation.
 */
export type SchoolDetailLevel = {
  name: string
  slug: string
  classrooms: SchoolDetailClassroomRow[]
  archived: SchoolDetailClassroomRow[]
  hiddenCount: number
  studentsCount: number
  teachersCount: number
}
/**
 * joinedVia : voie d'arrivée (ADR-0083 §4.2) ; referrerName : « NOM Prénoms » du parrain, null sans parrain, anonymisé, ou parrain d'un
 * autre établissement (l'enseignant parrainé ailleurs garde sa voie, sans nom). materials : ses matières ici (ADR-0103).
 */
export type SchoolDetailTeacherRow = {
  name: string
  materials: MaterialTag[]
  primary: boolean
  joinedVia: string | null
  referrerName: string | null
}
/** classroomsCount : les classes archivées ne comptent dans aucun total (ADR-0088). */
export type SchoolDetail = {
  publicId: string
  name: string
  sigle: string | null
  drenaName: string
  schoolType: string
  cycle: string
  status: string
  schoolCode: string | null
  schoolYear: string
  levels: SchoolDetailLevel[]
  teachers: SchoolDetailTeacherRow[]
  nationalCode: string | null
  teamInviteToken: string
  archivesShown: boolean
  schoolCodeRotatedAt: Date | null
  classroomsCount: number
}

/** ADR-0088 : une classe archivée reste visible sept jours. */
const ARCHIVE_WINDOW_MS = 7 * 86_400_000

/** La fiche d'un établissement, pour l'équipe. */
export class SchoolDetailQuery {
  async call(input: { publicId: string; schoolYear?: string; archives?: boolean; now?: Date }): Promise<SchoolDetail | null> {
    const { publicId, schoolYear = currentSchoolYear(), archives = false, now = systemClock.now() } = input
    const school = await db()
      .selectFrom("schools")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .where("schools.public_id", "=", publicId)
      .select([
        "schools.id",
        "schools.public_id as publicId",
        "schools.name",
        "schools.sigle",
        "drenas.name as drenaName",
        "schools.school_type as schoolType",
        "schools.cycle",
        "schools.status",
        "schools.school_code as schoolCode",
        "schools.national_code as nationalCode",
        "schools.team_invite_token as teamInviteToken",
        "schools.school_code_rotated_at as schoolCodeRotatedAt",
      ])
      .executeTakeFirst()
    if (!school) return null

    const { id, ...columns } = school
    const levels = await levelsOf(id, schoolYear, archives ? null : new Date(now.getTime() - ARCHIVE_WINDOW_MS))
    return {
      ...columns,
      schoolYear,
      levels,
      teachers: await teachersOf(id),
      archivesShown: archives,
      classroomsCount: sumOf(levels.map((level) => level.classrooms.length)),
    }
  }
}

const finalNumber = (name: string): number => Number(/\d+$/.exec(name)?.[0] ?? 0)

/** archivedAfter : les archivées plus anciennes restent masquées ; null les montre toutes. */
async function levelsOf(schoolId: number, schoolYear: string, archivedAfter: Date | null): Promise<SchoolDetailLevel[]> {
  const classrooms = await db()
    .selectFrom("classrooms")
    .innerJoin("levels", "levels.id", "classrooms.level_id")
    .leftJoin("series", "series.id", "classrooms.series_id")
    .where("classrooms.school_id", "=", schoolId)
    .where("classrooms.school_year", "=", schoolYear)
    .select(["classrooms.id", "classrooms.public_id", "classrooms.name", "classrooms.link_token", "classrooms.status"])
    .select(["levels.name as level", "levels.position", "levels.slug", "series.name as series", "classrooms.archived_at"])
    .execute()
  const ids = classrooms.map(({ id }) => id)
  // Les élèves de chaque classe (et non leur seul nombre) : un élève de deux classes du niveau compte une fois.
  const students = Map.groupBy(
    await db()
      .selectFrom("classroom_students")
      .where("classroom_id", "=", anyId(ids))
      .where("left_at", "is", null)
      .select(["classroom_id", "student_id"])
      .execute(),
    (row) => row.classroom_id,
  )
  const teachers = Map.groupBy(
    await db()
      .selectFrom("teacher_classrooms")
      .innerJoin("users", "users.id", "teacher_classrooms.teacher_id")
      .where("teacher_classrooms.classroom_id", "=", anyId(ids))
      .orderBy("users.last_name")
      .orderBy("users.first_name")
      .select(["teacher_classrooms.classroom_id", "teacher_classrooms.teacher_id", fullName().as("name")])
      .execute(),
    (row) => row.classroom_id,
  )
  const row = (classroom: (typeof classrooms)[number]): SchoolDetailClassroomRow => ({
    publicId: classroom.public_id,
    name: classroom.name,
    linkToken: classroom.link_token,
    studentsCount: students.get(classroom.id)?.length ?? 0,
    teacherNames: (teachers.get(classroom.id) ?? []).map(({ name }) => name),
    status: classroom.status,
  })

  const sorted = classrooms.sort(
    (a, b) =>
      a.position - b.position ||
      compareText(a.series ?? "", b.series ?? "") ||
      finalNumber(a.name) - finalNumber(b.name) ||
      compareText(a.name, b.name),
  )
  return [...Map.groupBy(sorted, ({ position }) => position).values()].map((group) => {
    const active = group.filter(({ status }) => status !== "archived")
    const archived = group.filter(({ status }) => status === "archived")
    const shown = archivedAfter ? archived.filter(({ archived_at }) => archived_at !== null && archived_at > archivedAfter) : archived
    return {
      name: group[0]?.level ?? "",
      slug: group[0]?.slug ?? "",
      classrooms: active.map(row),
      archived: shown.map(row),
      hiddenCount: archived.length - shown.length,
      studentsCount: new Set(active.flatMap(({ id }) => (students.get(id) ?? []).map((student) => student.student_id))).size,
      teachersCount: new Set(active.flatMap(({ id }) => (teachers.get(id) ?? []).map((teacher) => teacher.teacher_id))).size,
    }
  })
}

async function teachersOf(schoolId: number): Promise<SchoolDetailTeacherRow[]> {
  const rows = await db()
    .selectFrom("teacher_schools")
    .innerJoin("users", "users.id", "teacher_schools.teacher_id")
    .leftJoin("teacher_profiles", "teacher_profiles.user_id", "teacher_schools.teacher_id")
    .leftJoin("referrals", (join) =>
      join.onRef("referrals.referee_id", "=", "teacher_schools.teacher_id").onRef("referrals.school_id", "=", "teacher_schools.school_id"),
    )
    .leftJoin("users as referrers", (join) =>
      join.onRef("referrers.id", "=", "referrals.referrer_id").on("referrers.anonymized_at", "is", null),
    )
    .where("teacher_schools.school_id", "=", schoolId)
    .orderBy("teacher_schools.primary", "desc")
    .orderBy("users.last_name")
    .orderBy("users.first_name")
    .select([fullName().as("name"), TeacherMaterialsQuery.column("teacher_schools").as("tags"), "teacher_schools.primary"])
    .select("teacher_profiles.joined_via as joinedVia")
    .select(sql<string | null>`referrers.last_name || ' ' || referrers.first_name`.as("referrerName"))
    .execute()
  return rows.map(({ tags, ...row }) => ({ ...row, materials: TeacherMaterialsQuery.fromJson(tags) }))
}
