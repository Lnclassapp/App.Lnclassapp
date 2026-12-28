import { db } from "@lnclass/db"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { currentOrPrimarySchool, staffSchoolName } from "./current-school.ts"
import { PhotoVersions, usersWithPhoto } from "./photo-versions.ts"
import { type MaterialTag, TeacherMaterialsQuery } from "./teacher-materials-query.ts"

type Place = { classroomName: string | null; schoolName: string | null; materials: MaterialTag[] }
type Fields = Place & {
  firstName: string
  lastName: string
  contact: string | null
  role: string
  teamRole: string | null
  registeredOn: CalendarDate
  publicId: string
  photoVersion: string | null
}

/**
 * photoVersion : null sans photo (ADR-0060). materials : les matières de l'enseignant dans l'établissement affiché, dans
 * l'ordre (ADR-0103) ; [] pour les autres rôles.
 */
export class ProfileQueryRow {
  readonly firstName: string
  readonly lastName: string
  readonly contact: string | null
  readonly role: string
  readonly teamRole: string | null
  readonly classroomName: string | null
  readonly schoolName: string | null
  readonly materials: readonly MaterialTag[]
  readonly registeredOn: CalendarDate
  readonly publicId: string
  readonly photoVersion: string | null

  constructor(fields: Fields) {
    this.firstName = fields.firstName
    this.lastName = fields.lastName
    this.contact = fields.contact
    this.role = fields.role
    this.teamRole = fields.teamRole
    this.classroomName = fields.classroomName
    this.schoolName = fields.schoolName
    this.materials = fields.materials
    this.registeredOn = fields.registeredOn
    this.publicId = fields.publicId
    this.photoVersion = fields.photoVersion
  }

  get displayName(): string {
    return `${this.firstName} ${this.lastName}`
  }

  /** « 0701020304 » → « 07 01 02 03 04 », comme on dicte un numéro ; null pour un compte supprimé, qui n'en a plus. */
  get groupedContact(): string | null {
    return this.contact === null ? null : (this.contact.match(/\d{1,2}/g) ?? []).join(" ")
  }
}

export class ProfileQuery {
  /**
   * Classe principale active de l'élève et son établissement (UDR-0089) ; établissement courant de l'enseignant
   * (currentSchoolId = actor.schoolId, ADR-0094 §4.6), sinon le principal, et ses matières ; établissement de la direction.
   */
  async call({ userId, currentSchoolId = null }: { userId: number; currentSchoolId?: number | null }): Promise<ProfileQueryRow | null> {
    const user = await usersWithPhoto()
      .where("users.id", "=", userId)
      .select([
        "users.first_name",
        "users.last_name",
        "users.contact",
        "users.role",
        "users.team_role",
        "users.created_at",
        "users.public_id",
        PhotoVersions.CHECKSUM,
      ])
      .limit(1)
      .executeTakeFirst()
    if (!user) return null

    return new ProfileQueryRow({
      firstName: user.first_name,
      lastName: user.last_name,
      contact: user.contact,
      role: user.role,
      teamRole: user.team_role,
      registeredOn: toCalendarDate(user.created_at),
      publicId: user.public_id,
      photoVersion: PhotoVersions.of(user.checksum),
      ...(await placeOf(userId, user.role, currentSchoolId)),
    })
  }
}

async function placeOf(userId: number, role: string, currentSchoolId: number | null): Promise<Place> {
  if (role === "student") return { ...(await studentClassroom(userId)), materials: [] }
  if (role === "teacher") {
    const school = await currentOrPrimarySchool(userId, currentSchoolId)
    return { classroomName: null, schoolName: school?.name ?? null, materials: school ? await materialsOf(userId, school.id) : [] }
  }
  return { classroomName: null, schoolName: role === "school_admin" ? await staffSchoolName(userId) : null, materials: [] }
}

async function studentClassroom(userId: number): Promise<{ classroomName: string | null; schoolName: string | null }> {
  const row = await db()
    .selectFrom("classroom_students")
    .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
    .innerJoin("schools", "schools.id", "classrooms.school_id")
    .where("classroom_students.student_id", "=", userId)
    .where("classroom_students.primary", "=", true)
    .where("classroom_students.left_at", "is", null)
    .limit(1)
    .select(["classrooms.name as classroomName", "schools.name as schoolName"])
    .executeTakeFirst()
  return row ?? { classroomName: null, schoolName: null }
}

/** ADR-0103 : ses matières de l'établissement affiché, celles que « Mes matières » modifie. */
const materialsOf = async (userId: number, schoolId: number): Promise<MaterialTag[]> =>
  (await new TeacherMaterialsQuery().tagsFor({ teacherIds: [userId], schoolId })).get(userId) ?? []
