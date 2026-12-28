import { db } from "@lnclass/db"
import { ManageClassroomMembersPolicy } from "@lnclass/domain/classroom/policies/manage-classroom-members-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"

type Fields = {
  id: number
  publicId: string
  name: string
  levelName: string
  seriesName: string | null
  schoolId: number
  schoolName: string
  schoolPublicId: string
  schoolYear: string
  status: string
  linkToken: string
  joinCode: string
  maxStudents: number
  teacherIds: number[]
  studentIds: number[]
}

const MANAGE_POLICY = new ManageClassroomMembersPolicy()

/** Porte aussi les faits que lisent ReadClassroomPolicy, AssignPolicy et ManageClassroomMembersPolicy. */
export class ClassroomHeaderQueryRow {
  readonly id: number
  readonly publicId: string
  readonly name: string
  readonly levelName: string
  readonly seriesName: string | null
  readonly schoolId: number
  readonly schoolName: string
  readonly schoolPublicId: string
  readonly schoolYear: string
  readonly status: string
  readonly linkToken: string
  readonly joinCode: string
  readonly maxStudents: number
  readonly activeStudentsCount: number
  readonly teacherIds: number[]
  readonly studentIds: number[]

  constructor(fields: Fields) {
    this.id = fields.id
    this.publicId = fields.publicId
    this.name = fields.name
    this.levelName = fields.levelName
    this.seriesName = fields.seriesName
    this.schoolId = fields.schoolId
    this.schoolName = fields.schoolName
    this.schoolPublicId = fields.schoolPublicId
    this.schoolYear = fields.schoolYear
    this.status = fields.status
    this.linkToken = fields.linkToken
    this.joinCode = fields.joinCode
    this.maxStudents = fields.maxStudents
    this.activeStudentsCount = fields.studentIds.length
    this.teacherIds = fields.teacherIds
    this.studentIds = fields.studentIds
  }

  /** UDR-0081 §3.6 : le bloc du lien, pour qui gère la classe, et seulement sur une classe active. */
  isLinkShownTo(actor: Actor | null): boolean {
    return this.status === "active" && MANAGE_POLICY.call({ actor, classroom: this }).ok
  }
}

export class ClassroomHeaderQuery {
  async call({ publicId }: { publicId: string }): Promise<ClassroomHeaderQueryRow | null> {
    const row = await db()
      .selectFrom("classrooms")
      .innerJoin("levels", "levels.id", "classrooms.level_id")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .leftJoin("series", "series.id", "classrooms.series_id")
      .where("classrooms.public_id", "=", publicId)
      .select([
        "classrooms.id",
        "classrooms.public_id as publicId",
        "classrooms.name",
        "levels.name as levelName",
        "series.name as seriesName",
        "schools.id as schoolId",
        "schools.name as schoolName",
        "schools.public_id as schoolPublicId",
        "classrooms.school_year as schoolYear",
        "classrooms.status",
        "classrooms.link_token as linkToken",
        "classrooms.join_code as joinCode",
        "classrooms.max_students as maxStudents",
      ])
      .executeTakeFirst()
    if (!row) return null
    const students = await db()
      .selectFrom("classroom_students")
      .where("classroom_id", "=", row.id)
      .where("left_at", "is", null)
      .orderBy("student_id")
      .select("student_id")
      .execute()
    const teachers = await db()
      .selectFrom("teacher_classrooms")
      .where("classroom_id", "=", row.id)
      .orderBy("teacher_id")
      .select("teacher_id")
      .execute()
    return new ClassroomHeaderQueryRow({
      ...row,
      studentIds: students.map((student) => student.student_id),
      teacherIds: teachers.map((teacher) => teacher.teacher_id),
    })
  }
}
