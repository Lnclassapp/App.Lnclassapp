import { db } from "@lnclass/db"

export class UserNameRepository {
  /** id → prénom ; les identifiants null ou inconnus sont absents. */
  async firstNames(ids: readonly (number | null)[]): Promise<Map<number, string>> {
    const known = [...new Set(ids.filter((id) => id !== null))]
    if (known.length === 0) return new Map()
    const rows = await db().selectFrom("users").where("id", "in", known).select(["id", "first_name"]).execute()
    return new Map(rows.map((row) => [row.id, row.first_name]))
  }
}
