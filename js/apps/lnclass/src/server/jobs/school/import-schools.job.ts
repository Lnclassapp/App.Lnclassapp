import { ImportSchools } from "@lnclass/domain/school/use-cases/import-schools"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { ClassroomPlanRepository } from "#server/infrastructure/classroom/repositories/classroom-plan-repository.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { DrenaRepository } from "#server/infrastructure/school/repositories/drena-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { importJob } from "../shared/import.ts"

/** L'import des établissements, avec leur code et leurs classes ; en file sous IMPORT_JOBS.schools. */
export default importJob({
  name: "school/import_schools",
  adapter: () =>
    new ImportSchools({
      drenas: new DrenaRepository(),
      schools: new SchoolRepository(),
      classrooms: new ClassroomRepository(),
      taxonomy: new TaxonomyRepository(),
      classroomPlan: new ClassroomPlanRepository(),
    }),
})
