import { db } from "@lnclass/db"

/** isActive : un établissement inactif ou en brouillon se lit, sans geste (UDR-0056 §2.6). */
export type OwnSchoolQueryRow = {
  publicId: string
  name: string
  schoolType: string
  status: string
  directionInviteToken: string
  isActive: boolean
}

/** L'établissement de la direction connectée. */
export class OwnSchoolQuery {
  /** schoolId : celui de l'acteur, jamais un paramètre. */
  async call({ schoolId }: { schoolId: number | null }): Promise<OwnSchoolQueryRow | null> {
    if (schoolId === null) return null
    const row = await db()
      .selectFrom("schools")
      .where("id", "=", schoolId)
      .select(["public_id as publicId", "name", "school_type as schoolType", "status", "direction_invite_token as directionInviteToken"])
      .executeTakeFirst()
    return row ? { ...row, isActive: row.status === "active" } : null
  }
}
