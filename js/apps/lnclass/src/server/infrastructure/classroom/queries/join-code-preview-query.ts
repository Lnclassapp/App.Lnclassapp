import { db } from "@lnclass/db"
import { JoinCode } from "@lnclass/domain/classroom/entities/join-code"
import { LevelClassroomsQuery } from "./level-classrooms-query.ts"

/** Ce que la vérification du code révèle, et rien de plus : ni identifiant, ni effectif, ni enseignant, ni élève, ni jeton. */
export type CodeRow = { classroomName: string; levelName: string; schoolLabel: string; full: boolean }

/** L'aperçu public d'une classe par son code. */
export class JoinCodePreviewQuery {
  /**
   * La saisie est normalisée ici ; un code mal formé ne touche pas la base. Une classe archivée, un établissement qui n'est pas actif
   * et un code inconnu donnent le même null : la page ne dit pas lequel (CA-B3).
   */
  async code({ code }: { code: string | null }): Promise<CodeRow | null> {
    const normalized = JoinCode.normalize(code)
    if (!JoinCode.isValid(normalized)) return null
    const row = await db()
      .selectFrom("classrooms")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .innerJoin("levels", "levels.id", "classrooms.level_id")
      .where("classrooms.join_code", "=", normalized)
      .where("classrooms.status", "=", "active")
      .where("schools.status", "=", "active")
      .select([
        "classrooms.name as classroomName",
        "levels.name as levelName",
        "schools.sigle",
        "schools.name as schoolName",
        LevelClassroomsQuery.FULL.as("full"),
      ])
      .executeTakeFirst()
    if (!row) return null
    const { classroomName, levelName, sigle, schoolName, full } = row
    return { classroomName, levelName, schoolLabel: sigle?.trim() ? sigle : schoolName, full }
  }
}
