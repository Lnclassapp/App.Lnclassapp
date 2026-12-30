import { db } from "@lnclass/db"
import type { LearningDataEraserPort } from "@lnclass/domain/assessment/ports/learning-data-eraser-port"

export class LearningDataEraser implements LearningDataEraserPort {
  /**
   * Les clés sont en « restrict » et circulaires : une session de remédiation pointe sa lacune, une lacune pointe la session qui
   * l'a ouverte (obligatoire) et celle qui l'a résolue. L'ordre casse le cycle : les références facultatives, les feuilles, puis
   * les sessions.
   *
   * Seule écriture hors des lignes de l'élève : la lacune d'un autre élève résolue par l'une de ses sessions perd cette référence
   * et reste résolue. Un autre lien vers un autre élève ne se forme pas ; s'il existait, la clé refuserait l'effacement et la
   * transaction de l'anonymisation laisserait tout intact.
   */
  async eraseFor({ studentId }: { studentId: number }): Promise<true> {
    const sessions = db().selectFrom("exercise_sessions").select("id").where("student_id", "=", studentId)

    await db().updateTable("knowledge_gaps").set({ resolved_by_session_id: null }).where("resolved_by_session_id", "in", sessions).execute()
    // Le contrôle « remediation ⇔ lacune » impose de rendre la session « standard » en même temps : elle part juste après.
    await db()
      .updateTable("exercise_sessions")
      .set({ kind: "standard", knowledge_gap_id: null })
      .where("student_id", "=", studentId)
      .where("knowledge_gap_id", "is not", null)
      .execute()
    await db().deleteFrom("question_attempts").where("exercise_session_id", "in", sessions).execute()
    await db().deleteFrom("exercise_badges").where("student_id", "=", studentId).execute()
    await db().deleteFrom("essential_reads").where("student_id", "=", studentId).execute()
    await db().deleteFrom("knowledge_gaps").where("student_id", "=", studentId).execute()
    await db().deleteFrom("exercise_sessions").where("student_id", "=", studentId).execute()
    return true
  }
}
