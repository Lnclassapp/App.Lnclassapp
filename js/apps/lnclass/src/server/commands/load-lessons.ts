import { databaseTransaction } from "@lnclass/db"
import { ManageContentPolicy } from "@lnclass/domain/catalog/policies/manage-content-policy"
import { ImportCourseTree, type ReplaceMode } from "@lnclass/domain/catalog/use-cases/import-course-tree"
import {
  type LessonGuard,
  type LessonLoadStatus,
  type LoadLogger,
  LoadRepositoryLessons,
  type LoadSummary,
} from "@lnclass/domain/catalog/use-cases/load-repository-lessons"
import { RunImport } from "@lnclass/domain/catalog/use-cases/run-import"
import { StartImport } from "@lnclass/domain/catalog/use-cases/start-import"
import { systemClock } from "@lnclass/domain/shared/clock"
import pg from "pg"
import { publishCascade } from "#server/api/teams/publish-cascade.ts"
import { config } from "#server/config.ts"
import { describeError, log } from "#server/http/log.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { ContentTreeWriter } from "#server/infrastructure/catalog/repositories/content-tree-writer.ts"
import { CourseRepository } from "#server/infrastructure/catalog/repositories/course-repository.ts"
import { EssentialRepository } from "#server/infrastructure/catalog/repositories/essential-repository.ts"
import { ImportFileStore } from "#server/infrastructure/catalog/repositories/import-file-store.ts"
import { ImportReportRepository } from "#server/infrastructure/catalog/repositories/import-report-repository.ts"
import { ImportSchemaValidator } from "#server/infrastructure/catalog/repositories/import-schema-validator.ts"
import { ReferentialCompleter } from "#server/infrastructure/catalog/repositories/referential-completer.ts"
import { RepositoryLessonSource } from "#server/infrastructure/catalog/repositories/repository-lesson-source.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"

/** Le verrou de `rails contenus:charger` : pendant la bascule, les deux applications ne chargent jamais en même temps. */
const LOCK = "hashtext('contenus:charger')"

type Options = {
  /** Où sont les leçons : docs/contenus/lecons-traitees par défaut. */
  root?: string
  environmentName?: string | null
  prEnvironment?: boolean
  /** Le compte rendu, une phrase à la fois. */
  say?: (message: string) => void
  /** Ce qu'une personne a décidé à l'écran et que ce chargement laisse en place ; rien par défaut. */
  guard?: LessonGuard
}

/**
 * loaded : les leçons ont été lues une à une ; skipped : il n'y avait pas à charger, ou un autre démarrage s'en occupe ; refused : cet
 * environnement ou cet auteur n'en a pas le droit ; interrupted : une panne. failed : les leçons qui n'ont pas pu être chargées ou publiées ;
 * celle dont quelques exercices restent en brouillon est visible, elle n'y compte pas.
 */
export type LoadReport = {
  readonly outcome: "loaded" | "skipped" | "refused" | "interrupted"
  readonly examined: number
  readonly failed: number
}
const nothing = (outcome: LoadReport["outcome"]): LoadReport => ({ outcome, examined: 0, failed: 0 })

/**
 * `rails contenus:charger` : charge et publie les leçons du dépôt, puis dit ce qui a été fait. Relancée, elle ne refait rien.
 * Ne lève jamais : un déploiement ne tombe pas pour une leçon. À qui l'appelle de juger sur ce qu'elle rend.
 */
export async function loadLessons({
  root,
  environmentName = config().deployment,
  prEnvironment = config().prGate !== null,
  say = (message) => console.log(`[contenus] ${message}`),
  guard,
}: Options = {}): Promise<LoadReport> {
  // Un verrou de session demande une connexion à soi. Sans écoute, sa perte arrêterait le processus.
  const client = new pg.Client({ connectionString: config().database.url })
  client.on("error", () => {})
  try {
    await client.connect()
    const { rows } = await client.query<{ taken: boolean }>(`SELECT pg_try_advisory_lock(${LOCK}) AS taken`)
    if (!rows[0]?.taken) {
      logger.warn("[contenus] verrou pris par un autre démarrage : chargement sauté")
      say("un autre démarrage charge déjà les leçons : rien n'est chargé cette fois, le déploiement suivant reprendra.")
      return nothing("skipped")
    }
    const result = await wired(root, guard).call({ environmentName, prEnvironment })
    if (!result.ok) {
      say(`chargement refusé (${result.code}) : rien n'est chargé.`)
      return nothing("refused")
    }
    say(sentence(result.value, environmentName))
    for (const [name, status] of Object.entries(result.value.lessons)) say(`${name} : ${status}`)
    return reportOf(result.value)
  } catch (error) {
    const reason = `chargement automatique interrompu : ${summaryOf(error)}`
    logger.error(`[contenus] ${reason}`)
    say(reason)
    return nothing("interrupted")
  } finally {
    // Fermer la session rend le verrou.
    await client.end().catch((error: unknown) => logger.error(`[contenus] verrou non rendu : ${summaryOf(error)}`))
  }
}

/** Le journal du serveur : le use case y nomme chaque leçon en échec. */
const logger: LoadLogger = {
  info: (message) => log.info("lessons_load", { message }),
  warn: (message) => log.warn("lessons_load", { message }),
  error: (message) => log.error("lessons_load", { message }),
}

/** Une erreur de PostgreSQL peut citer une ligne entière : son sqlstate seul est dit. */
function summaryOf(error: unknown): string {
  const { error: name, message, sqlstate } = describeError(error)
  return [name, message ?? sqlstate].filter(Boolean).join(" : ")
}

function reportOf({ outcome, lessons, counts }: LoadSummary): LoadReport {
  if (outcome === "unknown_environment") return nothing("refused")
  if (outcome !== "done") return nothing("skipped")
  const failed = counts.failed + counts.refused + counts.not_started + counts.unpublished
  return { outcome: "loaded", examined: Object.keys(lessons).length, failed }
}

/** Le use case, sur les vrais adaptateurs. */
function wired(root: string | undefined, guard: LessonGuard | undefined): LoadRepositoryLessons {
  const reports = new ImportReportRepository()
  const files = new ImportFileStore()
  const users = new UserRepository()
  const courses = new CourseRepository()
  const essentials = new EssentialRepository()
  const exercises = new ExerciseRepository()
  const taxonomy = new TaxonomyRepository()
  const transaction = databaseTransaction
  const clock = systemClock
  const policy = new ManageContentPolicy()
  const auditLog = new AuditLogRepository()
  const engine = (replace: ReplaceMode) =>
    new RunImport({
      adapter: new ImportCourseTree({ courses, essentials, taxonomy, writer: new ContentTreeWriter(), replace }),
      schema: new ImportSchemaValidator(),
      ...{ reports, files, users, auditLog, transaction, clock },
    })
  return new LoadRepositoryLessons({
    ...{ reports, users, courses, essentials, exercises, taxonomy, policy, logger, clock },
    source: new RepositoryLessonSource({ ...(root === undefined ? {} : { root }), logger }),
    // L'import tourne ici même : rien à mettre en file.
    startImport: new StartImport({ reports, files, transaction, clock, queue: { enqueue: async () => true } }),
    runImport: engine("exercises"),
    runLessonImport: engine("lesson"),
    runCreateImport: engine("create_only"),
    publishCascade: publishCascade(),
    referential: new ReferentialCompleter(),
    ...(guard && { guard }),
  })
}

const LABELS = {
  created: "créée(s)",
  ignored: "ignorée(s) (déjà présente)",
  replaced: "remplacée(s)",
  loaded: "à sujets rechargée(s)",
  unchanged: "inchangée(s)",
  republished: "republiée(s)",
} satisfies Partial<Record<LessonLoadStatus, string>>

function sentence(summary: LoadSummary, environmentName: string | null): string {
  switch (summary.outcome) {
    case "skipped":
      return "environnement sans chargement automatique : rien n'est chargé."
    case "no_author":
      return "aucun membre d'équipe actif : rien n'est chargé."
    case "unknown_environment":
      return `environnement non reconnu (${(environmentName ?? "").trim()}) : rien n'est chargé, une ligne refusée est dans Imports.`
    case "done": {
      const { counts } = summary
      const troubles = LoadRepositoryLessons.TROUBLES.reduce((sum, status) => sum + counts[status], 0)
      const tally = Object.entries(LABELS).map(([status, label]) => `${counts[status as keyof typeof LABELS]} ${label}`)
      const total = Object.keys(summary.lessons).length
      return `${total} leçon(s) examinée(s) : ${[...tally, `${troubles} en échec ou incomplète(s)`].join(", ")}.`
    }
  }
}
