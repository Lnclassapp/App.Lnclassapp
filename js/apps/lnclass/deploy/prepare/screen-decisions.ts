// Ce qu'une personne a décidé à l'écran et que le chargement des vraies leçons ne défait pas. La commande générale, elle, suit toujours
// le dépôt.
import { db, sql } from "@lnclass/db"
import type { LessonGuard } from "@lnclass/domain/catalog/use-cases/load-repository-lessons"
import { SAMPLE_SLUGS } from "./samples.ts"

/** kept : les leçons écrites à l'écran que ce passage a laissées en place, par slug. */
export function screenDecisions(): { guard: LessonGuard; kept: string[] } {
  const kept: string[] = []
  const mayReplace = async (slug: string): Promise<boolean> => {
    if ((SAMPLE_SLUGS as readonly string[]).includes(slug) || (await loadedAutomatically(slug))) return true
    kept.push(slug)
    return false
  }
  return { guard: { mayRepublish: async (slug) => !(await oncePublished(slug)), mayReplace }, kept }
}

/**
 * La publication d'une leçon chargée a-t-elle déjà abouti ? Elle publie tout ensemble : une seule fiche ou un seul exercice daté le prouve,
 * et ce qui reste en brouillon l'est par choix. La date de la leçon seule ne dit rien : remplacée sur place, elle la garde, et son contenu
 * neuf attend encore. Une leçon archivée l'a été par quelqu'un.
 */
async function oncePublished(slug: string): Promise<boolean> {
  const { rows } = await sql<{ once: boolean }>`
    SELECT c.status = 'archived'
      OR EXISTS (SELECT 1 FROM exercises e WHERE e.course_id = c.id AND e.published_at IS NOT NULL)
      OR EXISTS (SELECT 1 FROM essentials n WHERE n.course_id = c.id AND n.published_at IS NOT NULL) AS once
    FROM courses c WHERE c.slug = ${slug}`.execute(db())
  return rows[0]?.once ?? false
}

/** Écrite pendant un import automatique, par son auteur. Un import rejoué garde la date de création de la leçon. */
async function loadedAutomatically(slug: string): Promise<boolean> {
  const { rows } = await sql`
    SELECT 1 FROM courses c JOIN import_reports r ON r.kind = 'course_tree' AND r.imported_by_id = c.author_id
      AND c.created_at BETWEEN r.created_at AND COALESCE(r.finished_at, r.updated_at)
    WHERE c.slug = ${slug} AND r.files -> 0 ->> 'name' LIKE 'chargement-automatique-%' LIMIT 1`.execute(db())
  return rows.length > 0
}
