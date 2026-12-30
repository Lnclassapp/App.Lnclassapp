/** Le schéma de pg-boss, à part des tables de Rails. */
export const JOBS_SCHEMA = "lnclass_js_jobs"

/** « crm/briefing » → « Crm::BriefingJob » : le nom sous lequel Rails mesurait déjà la tâche. */
export const railsClass = (name: string): string =>
  `${name
    .split("/")
    .map((part) => part.replace(/(?:^|_)(\w)/g, (_, letter: string) => letter.toUpperCase()))
    .join("::")}Job`
