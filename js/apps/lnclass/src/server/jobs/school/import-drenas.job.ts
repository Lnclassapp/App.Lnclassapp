import { ImportDrenas } from "@lnclass/domain/school/use-cases/import-drenas"
import { DrenaRepository } from "#server/infrastructure/school/repositories/drena-repository.ts"
import { importJob } from "../shared/import.ts"

/** L'import du fichier des DRENA. */
export default importJob({ name: "school/import_drenas", adapter: () => new ImportDrenas({ drenas: new DrenaRepository() }) })
