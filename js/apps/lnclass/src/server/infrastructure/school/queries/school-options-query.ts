import { db } from "@lnclass/db"

export type SchoolOptionsDrenaRow = { publicId: string; slug: string; name: string }
export type SchoolOptionsSchoolRow = { publicId: string; name: string }

/** Les listes de choix DRENA puis établissement. */
export class SchoolOptionsQuery {
  drenas(): Promise<SchoolOptionsDrenaRow[]> {
    return db().selectFrom("drenas").orderBy("name").select(["public_id as publicId", "slug", "name"]).execute()
  }

  schoolsFor({ drenaPublicId, status = "active" }: { drenaPublicId: string; status?: string }): Promise<SchoolOptionsSchoolRow[]> {
    return db()
      .selectFrom("schools")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .where("drenas.public_id", "=", drenaPublicId)
      .where("schools.status", "=", status)
      .orderBy("schools.name")
      .select(["schools.public_id as publicId", "schools.name"])
      .execute()
  }
}
