import type { ImportQueuePort } from "@lnclass/domain/catalog/ports/import-queue-port"
import { enqueue } from "#server/jobs/runner.ts"

/** La tâche de chaque type de rapport (config/initializers/imports.rb) : « school/import_schools » pour School::ImportSchoolsJob. */
export const IMPORT_JOBS: Readonly<Record<string, string>> = {
  schools: "school/import_schools",
  course_tree: "catalog/import_course_tree",
  classrooms: "classroom/generate_missing_classrooms",
  drenas: "school/import_drenas",
  school_codes: "school/regenerate_school_codes",
  classroom_links: "classroom/regenerate_classroom_links",
}

/** Chaque tâche reçoit { reportId }. */
export class ImportQueue implements ImportQueuePort {
  /** Une mise en file refusée est dite (ADR-0096 §4.3) ; un type inconnu lève. */
  async enqueue({ kind, reportId }: { kind: string; reportId: number }): Promise<boolean> {
    const job = IMPORT_JOBS[kind]
    if (job === undefined) throw new RangeError(`type de rapport sans tâche : ${JSON.stringify(kind)}`)
    return enqueue(job, { reportId })
  }
}
