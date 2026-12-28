import { ImportCourseTree } from "@lnclass/domain/catalog/use-cases/import-course-tree"
import { ContentTreeWriter } from "#server/infrastructure/catalog/repositories/content-tree-writer.ts"
import { CourseRepository } from "#server/infrastructure/catalog/repositories/course-repository.ts"
import { EssentialRepository } from "#server/infrastructure/catalog/repositories/essential-repository.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { importJob } from "../shared/import.ts"

/** ADR-0123 : l'écran Imports ne remplace jamais une leçon publiée, d'où le mode par défaut de l'adaptateur (draft). */
export const courseTreeAdapter = (): ImportCourseTree =>
  new ImportCourseTree({
    courses: new CourseRepository(),
    essentials: new EssentialRepository(),
    taxonomy: new TaxonomyRepository(),
    writer: new ContentTreeWriter(),
  })

/** L'import des fiches de cours complètes. */
export default importJob({ name: "catalog/import_course_tree", adapter: courseTreeAdapter })
