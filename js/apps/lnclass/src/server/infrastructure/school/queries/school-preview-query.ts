import { db } from "@lnclass/db"

export type SchoolPreviewQueryRow = { schoolName: string; drenaName: string }

/** Le nom de l'établissement d'un lien d'invitation, avant l'inscription. */
export class SchoolPreviewQuery {
  /** null : inconnu, inactif ou en brouillon, sans différence. */
  async call({ schoolId }: { schoolId: number | null }): Promise<SchoolPreviewQueryRow | null> {
    const row = await db()
      .selectFrom("schools")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .where("schools.id", "=", schoolId)
      .where("schools.status", "=", "active")
      .select(["schools.name as schoolName", "drenas.name as drenaName"])
      .executeTakeFirst()
    return row ?? null
  }
}
