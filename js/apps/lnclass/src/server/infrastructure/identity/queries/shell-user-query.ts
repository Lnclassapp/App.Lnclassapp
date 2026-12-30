import { db } from "@lnclass/db"
import { currentOrPrimarySchool, staffSchoolName } from "./current-school.ts"
import { PhotoVersions, usersWithPhoto } from "./photo-versions.ts"
import { TeacherMaterialsQuery } from "./teacher-materials-query.ts"

type AboutFields = {
  gender: string
  classroom?: string | null
  material?: string | null
  school?: string | null
  sigle?: string | null
  materialNames?: string[] | null
}

/**
 * UDR-0128 §3.1 : le message prêt de la carte d'aide nomme chaque élément ; gender accorde « enseignant(e) ».
 * sigle : celui de l'établissement de l'élève, pour sa carte de profil (UDR-0132 §3.1) ; absent du détail.
 */
export class ShellUserAbout {
  readonly gender: string
  readonly classroom: string | null
  readonly material: string | null
  readonly school: string | null
  readonly sigle: string | null
  readonly materialNames: string[] | null

  constructor({ gender, classroom = null, material = null, school = null, sigle = null, materialNames = null }: AboutFields) {
    this.gender = gender
    this.classroom = classroom
    this.material = material
    this.school = school
    this.sigle = sigle
    this.materialNames = materialNames
  }

  get detail(): string | null {
    return [this.classroom, this.material, this.school].filter((part) => part !== null).join(" · ") || null
  }
}

/**
 * detail : classe active de l'élève (ADR-0088 : une classe archivée n'est plus nommée) ; matières de l'enseignant dans son
 * établissement courant, et cet établissement (UDR-0098 §3.1, UDR-0126 §3.5) ; établissement de la direction (UDR-0052).
 * photoVersion : null sans photo (ADR-0060) ; about : les mêmes éléments, séparés, et le genre.
 */
export type ShellUserQueryRow = {
  name: string
  role: string
  detail: string | null
  publicId: string
  photoVersion: string | null
  about: ShellUserAbout
}

export class ShellUserQuery {
  /** currentSchoolId : actor.schoolId ; pour un enseignant, l'établissement courant s'il y est rattaché, sinon le principal. */
  async call({ userId, currentSchoolId = null }: { userId: number; currentSchoolId?: number | null }): Promise<ShellUserQueryRow | null> {
    const user = await usersWithPhoto()
      .where("users.id", "=", userId)
      .select(["users.first_name", "users.last_name", "users.role", "users.gender", "users.public_id", PhotoVersions.CHECKSUM])
      .limit(1)
      .executeTakeFirst()
    if (!user) return null

    const about = await aboutOf(userId, user.role, user.gender, currentSchoolId)
    return {
      name: `${user.first_name} ${user.last_name}`,
      role: user.role,
      detail: about.detail,
      publicId: user.public_id,
      photoVersion: PhotoVersions.of(user.checksum),
      about,
    }
  }
}

async function aboutOf(userId: number, role: string, gender: string, currentSchoolId: number | null): Promise<ShellUserAbout> {
  if (role === "student") return studentAbout(userId, gender)
  if (role === "teacher") return teacherAbout(userId, gender, currentSchoolId)
  return new ShellUserAbout({ gender, school: role === "school_admin" ? await staffSchoolName(userId) : null })
}

async function studentAbout(userId: number, gender: string): Promise<ShellUserAbout> {
  const row = await db()
    .selectFrom("classroom_students")
    .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
    .innerJoin("schools", "schools.id", "classrooms.school_id")
    .where("classroom_students.student_id", "=", userId)
    .where("classroom_students.primary", "=", true)
    .where("classroom_students.left_at", "is", null)
    .where("classrooms.status", "=", "active")
    .limit(1)
    .select(["classrooms.name as classroom", "schools.name as school", "schools.sigle"])
    .executeTakeFirst()
  return new ShellUserAbout({ gender, ...row })
}

async function teacherAbout(userId: number, gender: string, currentSchoolId: number | null): Promise<ShellUserAbout> {
  const school = await currentOrPrimarySchool(userId, currentSchoolId)
  if (!school) return new ShellUserAbout({ gender })

  const tags = (await new TeacherMaterialsQuery().tagsFor({ teacherIds: [userId], schoolId: school.id })).get(userId) ?? []
  return new ShellUserAbout({
    gender,
    material: TeacherMaterialsQuery.label(tags),
    school: school.name,
    materialNames: tags.map(({ name }) => name),
  })
}
