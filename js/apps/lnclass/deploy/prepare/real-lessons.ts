// Les vraies leçons déjà chargées et publiées, et leurs exercices : ce que retire-samples.ts et trial-data.ts mettent à la place du fictif.
import { db, sql } from "@lnclass/db"
import { untouchedSamples } from "./samples.ts"

export type RealExercise = {
  readonly id: number
  readonly publicId: string
  readonly courseId: number
  readonly courseSlug: string
  /** Rattaché à une notion : les plus courts, bons pour un devoir. */
  readonly fromNotion: boolean
  readonly questionCount: number
}

type Place = { levelId: number; materialId: number; seriesId: number | null }

/** Les mots qui disent le sujet : « thales » relie la leçon fictive à « Propriétés de Thalès dans un triangle ». */
const words = (slug: string): string[] => slug.split("-").filter((word) => word.length > 4)

/**
 * Les exercices publiés des vraies leçons d'un niveau et d'une matière. near : le slug d'une leçon fictive ; les vraies leçons qui
 * partagent un mot avec elle passent d'abord. Vide si le chargement n'a encore rien donné ici.
 */
export async function realExercises({ levelId, materialId, seriesId }: Place, near = ""): Promise<RealExercise[]> {
  const samples = (await untouchedSamples()).map(({ id }) => id)
  // Le sous-titre est celui du programme ; deux leçons fictives le portent aussi, d'où la liste exclue juste après.
  const { rows } = await sql<RealExercise>`
    SELECT e.id::int AS id, e.public_id AS "publicId", c.id::int AS "courseId", c.slug AS "courseSlug",
           e.essential_id IS NOT NULL AS "fromNotion",
           (SELECT count(*)::int FROM questions q WHERE q.exercise_id = e.id) AS "questionCount"
    FROM courses c JOIN exercises e ON e.course_id = c.id LEFT JOIN essentials n ON n.id = e.essential_id
    WHERE c.status = 'published' AND e.status = 'published' AND (n.id IS NULL OR n.status = 'published')
      AND c.level_id = ${levelId} AND c.material_id = ${materialId} AND c.series_id IS NOT DISTINCT FROM ${seriesId}
      AND c.subtitle LIKE 'Leçon % — progression DPFC%' AND c.id <> ALL(${samples}::bigint[])
      AND EXISTS (SELECT 1 FROM import_reports r WHERE r.status = 'completed' AND r.files -> 0 ->> 'name' LIKE 'chargement-automatique-%')
    ORDER BY c.id, e.essential_id IS NULL, e.position, e.id`.execute(db())
  const sought = words(near)
  const isNear = ({ courseSlug }: RealExercise): boolean => words(courseSlug).some((word) => sought.includes(word))
  return [...rows.filter(isNear), ...rows.filter((row) => !isNear(row))]
}
