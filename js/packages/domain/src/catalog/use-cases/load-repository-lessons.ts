import { createHash } from "node:crypto"
import type { ExerciseRepositoryPort } from "../../assessment/ports/exercise-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import { ImportUploadInput, Upload } from "../dtos/import-upload-input.ts"
import { type AutomaticLoadMode, AutomaticLoadStage } from "../entities/automatic-load-stage.ts"
import { ImportError } from "../entities/import-error.ts"
import type { ImportReport } from "../entities/import-report.ts"
import { charLength, firstChars, type Hash, isHash, squish, toArray, toText } from "../entities/ruby-text.ts"
import { type CourseKey, type CourseRepositoryPort, courseKey } from "../ports/course-repository-port.ts"
import type { EssentialRepositoryPort } from "../ports/essential-repository-port.ts"
import type { ImportReportRepositoryPort } from "../ports/import-report-repository-port.ts"
import type { LessonFile, LessonSourcePort } from "../ports/lesson-source-port.ts"
import type { ReferentialCompleterPort } from "../ports/referential-completer-port.ts"
import type { TaxonomyRepositoryPort } from "../ports/taxonomy-repository-port.ts"
import { parseJson } from "./parse-json.ts"
import type { PublishCascade } from "./publish-cascade.ts"
import type { RunImport } from "./run-import.ts"
import type { StartImport } from "./start-import.ts"
import { authorize, type TeamPolicy } from "./team-action.ts"

const KIND = "course_tree"
/** Le début du nom de fichier de chaque ligne d'import du chargement automatique (RepositoryLessonSource). */
const IMPORT_PREFIX = "chargement-automatique-"
/**
 * Le nom d'import d'une leçon chargée entière (mode lesson, Develop) : distinct de celui des chargements « exercices et sujets » qu'un même
 * fichier a pu recevoir avant l'amendement du 2026-11-04, dont l'empreinte ne dit pas que la leçon est entière. Commence par IMPORT_PREFIX :
 * un rapport orphelin est nettoyé comme les autres.
 */
const WHOLE_PREFIX = `${IMPORT_PREFIX}entiere-`
/** Journal d'un import refusé : ses premières erreurs, et seulement ces paramètres (aucune donnée personnelle). */
const LOGGED_ERRORS = 3
const LOGGED_PARAMS = ["keyword", "rule", "exception", "constraint"]
const LOGGED_LENGTH = 60
/** value n'est écrit que pour ces codes : il y nomme un niveau, une matière ou une série du fichier (jamais un texte de leçon). */
const LOGGED_VALUE_CODES = ["unknown_level", "unknown_material", "unknown_series", "series_not_allowed"]

/**
 * created et replaced : une leçon v3 écrite entière, absente ou à la place de celle du même titre (Develop ; Staging crée seulement) ;
 * loaded : les seuls exercices et sujets d'une leçon à sujets de devoir (Staging, ADR-0122) ; ignored : une leçon présente, laissée intacte.
 */
const STATUSES = [
  "created",
  "ignored",
  "replaced",
  "loaded",
  "unchanged",
  "republished",
  "failed",
  "refused",
  "not_started",
  "unpublished",
  "partially_published",
] as const
export type LessonLoadStatus = (typeof STATUSES)[number]
/** skipped (production, PR, nom absent), no_author (aucun membre d'équipe actif), unknown_environment (une ligne refusée est laissée), done. */
export type LoadOutcome = "skipped" | "no_author" | "unknown_environment" | "done"

/** lessons : le statut de chaque leçon, par nom d'import. */
export class LoadSummary {
  readonly outcome: LoadOutcome
  readonly lessons: Readonly<Record<string, LessonLoadStatus>>

  constructor(input: { outcome: LoadOutcome; lessons?: Readonly<Record<string, LessonLoadStatus>> }) {
    this.outcome = input.outcome
    this.lessons = input.lessons ?? {}
  }

  /** Le nombre de leçons par statut (tous, à zéro quand il n'y en a pas) ; la somme égale le nombre de fichiers. */
  get counts(): Record<LessonLoadStatus, number> {
    const counts = {
      ...{ created: 0, ignored: 0, replaced: 0, loaded: 0, unchanged: 0, republished: 0, failed: 0, refused: 0 },
      ...{ not_started: 0, unpublished: 0, partially_published: 0 },
    }
    for (const status of Object.values(this.lessons)) counts[status] += 1
    return counts
  }
}

/** Le journal du déploiement. */
export type LoadLogger = Readonly<Record<"info" | "warn" | "error", (message: string) => void>>

/** Ce qu'une personne a décidé à l'écran, et que le chargement laisse en place. Absent : Develop suit toujours le dépôt. */
export type LessonGuard = {
  /** Fichier inchangé, publication incomplète : la reprendre ? Non quand la leçon a déjà été publiée une fois. */
  mayRepublish(slug: string): Promise<boolean>
  /** Une leçon de même clé est présente : la remplacer ? Non quand une personne l'a écrite. */
  mayReplace(slug: string): Promise<boolean>
}

type Dependencies = {
  source: LessonSourcePort
  reports: ImportReportRepositoryPort
  users: UserRepositoryPort
  courses: CourseRepositoryPort
  essentials: EssentialRepositoryPort
  exercises: ExerciseRepositoryPort
  taxonomy: TaxonomyRepositoryPort
  startImport: Pick<StartImport, "call">
  /** Avec l'adaptateur ImportCourseTree en mode exercises. */
  runImport: Pick<RunImport, "call">
  /** En mode lesson. */
  runLessonImport: Pick<RunImport, "call">
  /** En mode create_only. */
  runCreateImport: Pick<RunImport, "call">
  publishCascade: Pick<PublishCascade, "call">
  policy: TeamPolicy
  logger: LoadLogger
  clock: Clock
  referential: ReferentialCompleterPort
  guard?: LessonGuard
}

/**
 * Develop remplace entière chaque leçon v3 du dépôt ; Staging recharge les exercices et sujets des leçons à sujets de devoir et crée les leçons
 * v3 absentes du programme sans toucher aux présentes ; production jamais (ADR-0108, 0113, 0116, 0121, 0123).
 */
export class LoadRepositoryLessons {
  static readonly STATUSES = STATUSES
  /** Les statuts qui disent un échec ou une publication incomplète. */
  static readonly TROUBLES: readonly LessonLoadStatus[] = ["failed", "refused", "not_started", "unpublished", "partially_published"]
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * → le bilan | forbidden (l'auteur n'a plus le droit de gérer les contenus). Les erreurs d'un fichier restent dans sa ligne d'import ; une
   * exception sur une leçon est journalisée avec son nom (failed) et les leçons suivantes sont tentées.
   */
  async call(input: { environmentName: string | null; prEnvironment: boolean }): Promise<Result<LoadSummary>> {
    const { users, policy, source } = this.#deps
    const stage = AutomaticLoadStage.for({ name: input.environmentName, prEnvironment: input.prEnvironment })
    if (stage.isSkip) return done("skipped")

    const oldest = await users.oldestActiveTeamActor()
    if (oldest === null) return done("no_author")
    const allowed = authorize(policy, oldest)
    if (!allowed.ok) return allowed
    if (stage.isUnknown) return this.#rejectUnknown(stage, allowed.value)

    await this.#failOrphans()
    await this.#completeReferential()
    const ignored: LessonFile[] = []
    const chosen: (readonly [LessonFile, AutomaticLoadMode])[] = []
    for (const lesson of await source.lessons()) {
      const mode = stage.modeFor({ levelDirectory: lesson.levelDirectory, subjects: lesson.subjects })
      if (mode === null) ignored.push(lesson)
      else chosen.push([lesson, mode])
    }
    this.#logIgnored(ignored)
    const lessons: Record<string, LessonLoadStatus> = {}
    for (const [lesson, mode] of chosen) lessons[lesson.importName] = await this.#loadSafely(lesson, mode, allowed.value)
    return done("done", lessons)
  }

  async #rejectUnknown({ name }: AutomaticLoadStage, actor: Actor): Promise<Result<LoadSummary>> {
    await this.#deps.reports.recordRejection({
      kind: KIND,
      checksumSha256: createHash("sha256").update(`unknown_environment:${name}`).digest("hex"),
      importedById: actor.userId,
      at: this.#deps.clock.now(),
      errors: [new ImportError({ path: "$", code: "unknown_environment", params: { name } })],
    })
    return done("unknown_environment")
  }

  /**
   * ADR-0123 §9 : un chargement tué en pleine leçon laisse son rapport « en cours », qui ferait refuser tout import du type pendant 10 minutes
   * (StartImport) ; sous le verrou consultatif, aucun autre chargement ne tourne : ces rapports sont orphelins. Un échec ici est journalisé et
   * le chargement continue.
   */
  async #failOrphans(): Promise<void> {
    const { reports, logger, clock } = this.#deps
    try {
      const failed = await reports.failRunningNamed({ kind: KIND, prefix: IMPORT_PREFIX, at: clock.now() })
      if (failed.length === 0) return
      logger.warn(`[contenus] ${failed.length} import(s) d'un chargement interrompu passé(s) en échec : ${failed.join(", ")}`)
    } catch (error) {
      logger.error(`[contenus] imports interrompus non nettoyés (${describe(error)})`)
    }
  }

  /** ADR-0123 §8 : crée, avant le chargement, ce qui manque du référentiel de base ; journalisé. Un échec ne bloque rien. */
  async #completeReferential(): Promise<void> {
    const { referential, logger } = this.#deps
    try {
      const created = await referential.complete()
      const named = [
        ["niveaux", created.levels],
        ["séries", created.series],
        ["couples", created.pairs],
        ["matières", created.materials],
      ] as const
      const parts = named.filter(([, names]) => names.length > 0).map(([label, names]) => `${label} ${names.join(", ")}`)
      if (created.planEntries.length > 0) parts.push(`barème ${created.planEntries.length} entrée(s)`)
      if (created.drenas.length > 0) parts.push(`DRENA ${created.drenas.length}`)
      if (parts.length > 0) logger.info(`[contenus] référentiel complété : ${parts.join(" ; ")}`)
      const { conflicts, interruptions } = created
      if (conflicts.length > 0) logger.warn(`[contenus] référentiel : non créé (déjà pris) : ${conflicts.join(", ")}`)
      if (interruptions.length > 0) logger.error(`[contenus] référentiel interrompu : ${interruptions.join(" ; ")}`)
    } catch (error) {
      logger.error(`[contenus] référentiel non complété (${describe(error)})`)
    }
  }

  /** Une ligne par démarrage : les fichiers v3 lus mais pas chargés ici, comptés par dossier de niveau (une vague mal rangée se voit). */
  #logIgnored(lessons: readonly LessonFile[]): void {
    if (lessons.length === 0) return

    const tally = new Map<string, number>()
    for (const { levelDirectory } of lessons) tally.set(levelDirectory, (tally.get(levelDirectory) ?? 0) + 1)
    const counts = [...tally.keys()].sort().map((folder) => `${folder} ${tally.get(folder)}`)
    this.#deps.logger.info(`[contenus] fichier(s) v3 non chargé(s) ici : ${counts.join(", ")}`)
  }

  async #loadSafely(lesson: LessonFile, mode: AutomaticLoadMode, actor: Actor): Promise<LessonLoadStatus> {
    try {
      return await this.#load(lesson, mode, actor)
    } catch (error) {
      this.#deps.logger.error(`[contenus] ${nameOf(lesson)} : échec (${describe(error)})`)
      return "failed"
    }
  }

  async #load(lesson: LessonFile, mode: AutomaticLoadMode, actor: Actor): Promise<LessonLoadStatus> {
    const { reports, startImport, runImport, runLessonImport, runCreateImport, logger, guard } = this.#deps
    if (mode === "create_only" && (await this.#isPresent(lesson))) return "ignored"
    const fileName = mode === "lesson" ? lesson.importName.replace(IMPORT_PREFIX, WHOLE_PREFIX) : lesson.importName
    if ((await reports.lastLoadedChecksum({ kind: KIND, fileName })) === lesson.checksumSha256) return this.#republish(lesson, actor)

    // Lu avant l'import, qui écrit la leçon.
    const replacedSlug = mode === "lesson" ? await this.#presentSlug(lesson) : undefined
    if (guard && replacedSlug !== undefined && !(await guard.mayReplace(replacedSlug))) {
      logger.info(`[contenus] ${nameOf(lesson)} : leçon écrite à l'écran, laissée en place (${replacedSlug})`)
      return "ignored"
    }
    const loaded = mode === "exercises" ? "loaded" : replacedSlug === undefined ? "created" : "replaced"
    const upload = new Upload({ content: Buffer.from(lesson.content), filename: fileName })
    const started = await startImport.call({ actor, dto: new ImportUploadInput({ kind: KIND, files: [upload] }) })
    if (!started.ok) {
      logger.error(`[contenus] ${nameOf(lesson)} : import non démarré (${started.code} ${JSON.stringify(started.errors)})`)
      return "not_started"
    }

    const run = { lesson: runLessonImport, create_only: runCreateImport, exercises: runImport }[mode]
    const ran = await run.call({ reportId: started.value.id })
    if (!ran.ok) {
      logger.error(`[contenus] ${nameOf(lesson)} : import en échec (${ran.code})`)
      return "refused"
    }
    const report = ran.value
    if (report === null) throw new Error("rapport d'import introuvable")
    if (report.status !== "completed" || report.errorCount !== 0) {
      const refusal = `import refusé (${report.status}, ${report.errorCount} erreur(s)), voir Imports${refusalReasons(report)}`
      logger.warn(`[contenus] ${nameOf(lesson)} : ${refusal}`)
      return "refused"
    }
    if (mode === "create_only" && report.importedCount === 0) return "ignored"

    if (loaded !== "loaded") {
      logger.info(`[contenus] ${nameOf(lesson)} : leçon ${loaded === "replaced" ? "remplacée entière" : "créée"} (${fileName})`)
    }
    return this.#guarded(lesson, async () => this.#publish(lesson, actor, await this.#slugOf(lesson), loaded))
  }

  /** Fichier inchangé : pas de réimport, mais une publication qui a échoué après un import réussi est reprise. Tout publié : rien. */
  #republish(lesson: LessonFile, actor: Actor): Promise<LessonLoadStatus> {
    return this.#guarded(lesson, async () => {
      const slug = await this.#slugOf(lesson)
      const { guard } = this.#deps
      const pending = (await this.#hasPendingPublication(slug)) && (guard === undefined || (await guard.mayRepublish(slug)))
      return pending ? this.#publish(lesson, actor, slug, "republished") : "unchanged"
    })
  }

  async #hasPendingPublication(slug: string): Promise<boolean> {
    const { courses, exercises, essentials } = this.#deps
    const course = await courses.findBySlug({ slug })
    if (course === null) throw new Error(`leçon introuvable : ${slug}`)
    if (course.status !== "published") return true
    if ((await exercises.draftPublicIds({ courseId: course.id })).length > 0) return true
    return (await essentials.draftSlugs({ courseId: course.id })).length > 0
  }

  /** La cascade de publication, journalisée ; un échec ne touche ni l'import ni les autres leçons. */
  async #publish(lesson: LessonFile, actor: Actor, slug: string, status: LessonLoadStatus): Promise<LessonLoadStatus> {
    const { publishCascade, logger } = this.#deps
    const result = await publishCascade.call({ actor, root: "course", slug })
    if (!result.ok) {
      logger.error(`[contenus] ${nameOf(lesson)} : publication refusée (${result.code})`)
      return "unpublished"
    }
    const { skipped, exercises } = result.value
    if (skipped > 0) {
      const left = `${skipped} exercice(s) laissé(s) en brouillon (non publiables), ${exercises} publié(s)`
      logger.warn(`[contenus] ${nameOf(lesson)} : ${left}`)
      return "partially_published"
    }
    logger.info(`[contenus] ${nameOf(lesson)} : publiée, ${exercises} exercice(s) publié(s)`)
    return status
  }

  async #guarded(lesson: LessonFile, publication: () => Promise<LessonLoadStatus>): Promise<LessonLoadStatus> {
    try {
      return await publication()
    } catch (error) {
      this.#deps.logger.error(`[contenus] ${nameOf(lesson)} : publication interrompue (${describe(error)})`)
      return "unpublished"
    }
  }

  /** La leçon que l'import vient d'écrire (ou de remplacer), retrouvée par la clé de doublon de l'import. */
  async #slugOf(lesson: LessonFile): Promise<string> {
    const slug = await this.#presentSlug(lesson)
    if (slug === undefined) throw new Error("leçon introuvable après l'import")
    return slug
  }

  /** Un niveau ou une matière inconnus : non (l'import refusera la leçon dans sa ligne). */
  async #isPresent(lesson: LessonFile): Promise<boolean> {
    return (await this.#presentSlug(lesson)) !== undefined
  }

  async #presentSlug(lesson: LessonFile): Promise<string | undefined> {
    return (await this.#deps.courses.slugsByKey()).get(await this.#keyOf(lesson))
  }

  async #keyOf(lesson: LessonFile): Promise<CourseKey> {
    const course = courseOf(lesson)
    const lookup = await this.#deps.taxonomy.lookup()
    return courseKey(toText(course.name), {
      levelId: lookup.resolveLevel(toText(course.level_name))?.id ?? null,
      materialId: lookup.resolveMaterial(toText(course.material_name))?.id ?? null,
      seriesId: lookup.resolveSeries(toText(course.series_name))?.id ?? null,
    })
  }
}

const done = (outcome: LoadOutcome, lessons: Readonly<Record<string, LessonLoadStatus>> = {}): Result<LoadSummary> =>
  success(new LoadSummary({ outcome, lessons }))

const describe = (error: unknown): string => (error instanceof Error ? `${error.name} : ${error.message}` : String(error))

function courseOf(lesson: LessonFile): Hash {
  const document = parseJson(lesson.content)
  const course = isHash(document) ? toArray(document.courses)[0] : null
  if (!isHash(course)) throw new Error("fichier sans leçon")
  return course
}
/** Pour le journal, y compris celui d'un échec : un fichier sans leçon lisible y porte son nom d'import. */
function nameOf(lesson: LessonFile): string {
  try {
    return squish(toText(courseOf(lesson).name))
  } catch {
    return lesson.importName
  }
}

/**
 * Les premières erreurs du rapport : code, chemin et paramètres sûrs. Ni nom de leçon ou de notion, ni texte du fichier, ni donnée d'élève.
 * Ne lève jamais : le refus reste journalisé comme refus.
 */
function refusalReasons({ importErrors }: ImportReport): string {
  try {
    const reasons = importErrors.slice(0, LOGGED_ERRORS).map(({ code, path, params }) => {
      const keys = LOGGED_VALUE_CODES.includes(code) ? ["value", ...LOGGED_PARAMS] : LOGGED_PARAMS
      const details = keys.filter((key) => key in params).map((key) => `${key}: ${truncated(toText(params[key]))}`)
      return [code, path, ...(details.length > 0 ? [`(${details.join(", ")})`] : [])].join(" ")
    })
    return reasons.length === 0 ? "" : ` : ${reasons.join(" ; ")}`
  } catch {
    return ""
  }
}

const truncated = (text: string): string => (charLength(text) > LOGGED_LENGTH ? `${firstChars(text, LOGGED_LENGTH - 3)}...` : text)
