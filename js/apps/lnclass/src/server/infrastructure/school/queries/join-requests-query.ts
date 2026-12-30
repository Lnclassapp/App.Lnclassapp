import { db } from "@lnclass/db"
import { type MaterialTag, TeacherMaterialsQuery } from "#server/infrastructure/identity/queries/teacher-materials-query.ts"
import { isUnattached } from "#server/infrastructure/shared/unattached.ts"
import { fullName } from "./sql.ts"

/** materials : toutes les listes du demandeur, sans doublon (il n'a aucun rattachement, ADR-0103 §4.3). */
export type JoinRequestColleagueRow = { publicId: string; name: string; materials: MaterialTag[]; createdAt: Date }
export type JoinRequestTeamRow = JoinRequestColleagueRow & { contact: string | null }
export type JoinRequestColleagues = { schoolName: string; requests: JoinRequestColleagueRow[] }
export type JoinRequestStatus = { schoolName: string; status: string }

/** Les demandes de rattachement en attente, vues par l'équipe, par un collègue, et par le demandeur. */
export class JoinRequestsQuery {
  /** La plus ancienne d'abord. */
  async forSchool({ schoolPublicId }: { schoolPublicId: string }): Promise<JoinRequestTeamRow[]> {
    const rows = await pending()
      .innerJoin("schools", "schools.id", "school_join_requests.school_id")
      .where("schools.public_id", "=", schoolPublicId)
      .select("users.contact")
      .execute()
    return rows.map(({ tags, ...row }) => ({ ...row, materials: TeacherMaterialsQuery.fromJson(tags) }))
  }

  /**
   * Demandes de l'établissement courant d'un enseignant (schoolId : celui de l'acteur, ADR-0094) ; null s'il n'y est pas rattaché ou
   * sans demande.
   */
  async forColleague({ teacherId, schoolId }: { teacherId: number; schoolId: number | null }): Promise<JoinRequestColleagues | null> {
    if (schoolId === null) return null
    const school = await db()
      .selectFrom("teacher_schools")
      .innerJoin("schools", "schools.id", "teacher_schools.school_id")
      .where("teacher_schools.teacher_id", "=", teacherId)
      .where("teacher_schools.school_id", "=", schoolId)
      .select("schools.name")
      .executeTakeFirst()
    if (!school) return null

    const rows = await pending()
      .where("school_join_requests.school_id", "=", schoolId)
      .where("school_join_requests.teacher_id", "<>", teacherId)
      .execute()
    const requests = rows.map(({ tags, ...row }) => ({ ...row, materials: TeacherMaterialsQuery.fromJson(tags) }))
    return requests.length > 0 ? { schoolName: school.name, requests } : null
  }

  /** La demande appartient-elle à l'établissement de l'URL ? */
  async isInSchool({ publicId, schoolPublicId }: { publicId: string; schoolPublicId: string }): Promise<boolean> {
    const found = await requests()
      .where("school_join_requests.public_id", "=", publicId)
      .where("schools.public_id", "=", schoolPublicId)
      .select("school_join_requests.id")
      .executeTakeFirst()
    return found !== undefined
  }

  /** null : enseignant sans demande. */
  async statusFor({ teacherId }: { teacherId: number }): Promise<JoinRequestStatus | null> {
    const found = await requests()
      .where("school_join_requests.teacher_id", "=", teacherId)
      .select(["schools.name as schoolName", "school_join_requests.status"])
      .executeTakeFirst()
    return found ?? null
  }
}

const requests = () => db().selectFrom("school_join_requests").innerJoin("schools", "schools.id", "school_join_requests.school_id")

const pending = () =>
  db()
    .selectFrom("school_join_requests")
    .innerJoin("users", "users.id", "school_join_requests.teacher_id")
    .where("school_join_requests.status", "=", "pending")
    .where(isUnattached("school_join_requests.teacher_id"))
    .orderBy("school_join_requests.created_at")
    .orderBy("school_join_requests.id")
    .select(["school_join_requests.public_id as publicId", "school_join_requests.created_at as createdAt"])
    .select([fullName().as("name"), TeacherMaterialsQuery.column("school_join_requests").as("tags")])
