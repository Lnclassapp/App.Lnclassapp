// Une leçon fictive remplacée par la vraie prend de nouveaux exercices, et les devoirs donnés sur les anciens partent avec eux.
// On les note avant le chargement, on les redonne après sur la même leçon. La table survit à un arrêt entre les deux.
import { db, sql, transaction } from "@lnclass/db"

type Kept = { publicId: string; classroomId: number; courseId: number; title: string | null; position: number }

/** Note chaque devoir en cours, avec la leçon, le titre et le rang de son exercice. */
export async function keepAssignments(): Promise<void> {
  await sql`CREATE TABLE IF NOT EXISTS preparation.kept_assignments
    (public_id text PRIMARY KEY, line jsonb NOT NULL, course_id bigint NOT NULL, title text, position integer NOT NULL)`.execute(db())
  await sql`INSERT INTO preparation.kept_assignments
    SELECT a.public_id, to_jsonb(a), e.course_id, e.title, e.position
    FROM classroom_assignments a JOIN exercises e ON a.assignable_type = 'Exercise' AND e.id = a.assignable_id
    WHERE a.status = 'active'
    ON CONFLICT (public_id) DO UPDATE SET line = excluded.line, course_id = excluded.course_id, title = excluded.title, position = excluded.position`.execute(
    db(),
  )
}

/** Redonne les devoirs disparus, à l'identique (même adresse, mêmes dates), et rend leur nombre. Sans exercice libre, le devoir reste noté. */
export async function restoreAssignments(): Promise<number> {
  return transaction(async () => {
    // Encore en base (en cours ou retiré par l'enseignant), ou sa classe n'existe plus : plus rien à redonner.
    await sql`DELETE FROM preparation.kept_assignments k WHERE EXISTS (SELECT 1 FROM classroom_assignments a WHERE a.public_id = k.public_id)
      OR NOT EXISTS (SELECT 1 FROM classrooms c WHERE c.id = (k.line ->> 'classroom_id')::bigint)`.execute(db())
    const { rows } = await sql<Kept>`
      SELECT public_id AS "publicId", (line ->> 'classroom_id')::int AS "classroomId", course_id::int AS "courseId", title, position
      FROM preparation.kept_assignments ORDER BY (line ->> 'id')::bigint`.execute(db())
    let restored = 0
    for (const kept of rows) {
      const exerciseId = await freeExercise(kept)
      if (exerciseId === undefined) continue
      await sql`INSERT INTO classroom_assignments
        SELECT a.* FROM preparation.kept_assignments k,
          jsonb_populate_record(NULL::classroom_assignments, k.line || jsonb_build_object('assignable_id', ${exerciseId}::bigint)) a
        WHERE k.public_id = ${kept.publicId}`.execute(db())
      await sql`DELETE FROM preparation.kept_assignments WHERE public_id = ${kept.publicId}`.execute(db())
      restored += 1
    }
    return restored
  })
}

/** L'exercice publié de la même leçon le plus proche de l'ancien : son titre, sinon son rang ; jamais un exercice déjà donné à la classe. */
async function freeExercise({ classroomId, courseId, title, position }: Kept): Promise<number | undefined> {
  const { rows } = await sql<{ id: number }>`
    SELECT e.id::int AS id FROM exercises e JOIN courses c ON c.id = e.course_id
    WHERE e.course_id = ${courseId} AND e.status = 'published' AND c.status = 'published' AND NOT EXISTS (
      SELECT 1 FROM classroom_assignments a
      WHERE a.classroom_id = ${classroomId} AND a.assignable_type = 'Exercise' AND a.assignable_id = e.id AND a.status = 'active')
    ORDER BY e.title IS NOT DISTINCT FROM ${title} DESC, e.essential_id IS NULL, e.position = ${position} DESC, e.position, e.id
    LIMIT 1`.execute(db())
  return rows[0]?.id
}
