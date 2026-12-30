import { db, sql } from "@lnclass/db"
import { LevelClassroomsQuery } from "./level-classrooms-query.ts"

/** full : la page du lien le dit au lieu d'offrir le formulaire ; archived : le bandeau le dit (ADR-0088), et JoinPolicy refuse l'entrée. */
export type LinkRow = { classroomName: string; schoolName: string; levelName: string; full: boolean; archived: boolean }

/** L'aperçu public d'une classe par le jeton de son lien. */
export class JoinPreviewQuery {
  /**
   * ADR-0085 §4.1 : le lien ne vaut que pour une classe d'un établissement actif. Une classe archivée garde son lien, et la page le dit.
   * null : jeton inconnu ou changé, établissement en brouillon ou désactivé.
   */
  async link({ token }: { token: string | null }): Promise<LinkRow | null> {
    if (!token) return null
    const row = await db()
      .selectFrom("classrooms")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .innerJoin("levels", "levels.id", "classrooms.level_id")
      .where("classrooms.link_token", "=", token)
      .where("schools.status", "=", "active")
      .select([
        "classrooms.name as classroomName",
        "schools.name as schoolName",
        "levels.name as levelName",
        LevelClassroomsQuery.FULL.as("full"),
        sql<boolean>`(classrooms.status = 'archived')`.as("archived"),
      ])
      .executeTakeFirst()
    return row ?? null
  }
}
