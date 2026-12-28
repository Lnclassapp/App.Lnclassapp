import { db } from "@lnclass/db"
import { Staff } from "@lnclass/domain/school/entities/staff"
import { countAll, fullName } from "./sql.ts"

export type SchoolStaffQueryRow = {
  userId: number
  publicId: string
  name: string
  joinedVia: string
  joinedAt: Date
  position: string | null
}
/** gender : accorde « retiré » ou « retirée ». deletionDueAt : le jour où le compte est supprimé. */
export type SchoolStaffArchivedRow = {
  publicId: string
  name: string
  schoolPublicId: string
  schoolName: string
  archivedByName: string
  archivedAt: Date
  joinedVia: string
  gender: string
  deletionDueAt: Date
}

const RETENTION_MS = Staff.RETENTION_DAYS * 86_400_000

/** Les comptes direction d'un établissement. */
export class SchoolStaffQuery {
  /** Les directions actives, de la plus ancienne à la plus récente. */
  activeFor({ schoolId }: { schoolId: number }): Promise<SchoolStaffQueryRow[]> {
    return rows(schoolId).orderBy("school_staffs.created_at").orderBy("school_staffs.id").execute()
  }

  /** Le nombre de directions actives arrivées par le code (le « 2 / 3 » du bloc). */
  async byCodeCount({ schoolId }: { schoolId: number }): Promise<number> {
    return (await active(schoolId).where("school_staffs.joined_via", "=", "code").select(countAll).executeTakeFirstOrThrow()).count
  }

  /** Bandeau d'arrivée : les arrivées depuis `since`, sauf la personne qui lit, la plus récente d'abord. */
  recentArrivals(input: { schoolId: number; since: Date; exceptUserId: number; limit?: number }): Promise<SchoolStaffQueryRow[]> {
    const { schoolId, since, exceptUserId, limit = 3 } = input
    return rows(schoolId)
      .where("school_staffs.created_at", ">=", since)
      .where("school_staffs.user_id", "<>", exceptUserId)
      .orderBy("school_staffs.created_at", "desc")
      .orderBy("school_staffs.id", "desc")
      .limit(limit)
      .execute()
  }

  /** Les directions retirées, la plus récente d'abord ; tous établissements si schoolId est null. */
  async archived({ schoolId = null }: { schoolId?: number | null } = {}): Promise<SchoolStaffArchivedRow[]> {
    const scope = db()
      .selectFrom("school_staffs")
      .innerJoin("users", "users.id", "school_staffs.user_id")
      .innerJoin("schools", "schools.id", "school_staffs.school_id")
      .innerJoin("users as authors", "authors.id", "school_staffs.archived_by_id")
      .where("school_staffs.archived_at", "is not", null)
    const found = await (schoolId === null ? scope : scope.where("school_staffs.school_id", "=", schoolId))
      .orderBy("school_staffs.archived_at", "desc")
      .orderBy("school_staffs.id", "desc")
      .select(["users.public_id as publicId", fullName().as("name"), "schools.public_id as schoolPublicId", "schools.name as schoolName"])
      .select([fullName("authors").as("archivedByName"), "school_staffs.archived_at as archivedAt"])
      .select(["school_staffs.joined_via as joinedVia", "users.gender"])
      .$narrowType<{ archivedAt: Date }>()
      .execute()
    return found.map((row) => ({ ...row, deletionDueAt: new Date(row.archivedAt.getTime() + RETENTION_MS) }))
  }
}

const active = (schoolId: number) =>
  db()
    .selectFrom("school_staffs")
    .innerJoin("users", "users.id", "school_staffs.user_id")
    .where("school_staffs.archived_at", "is", null)
    .where("school_staffs.school_id", "=", schoolId)

const rows = (schoolId: number) =>
  active(schoolId)
    .select(["school_staffs.user_id as userId", "users.public_id as publicId", fullName().as("name")])
    .select(["school_staffs.joined_via as joinedVia", "school_staffs.created_at as joinedAt", "school_staffs.position"])
