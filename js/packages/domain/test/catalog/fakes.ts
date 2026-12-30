import { Course } from "../../src/catalog/entities/course.ts"
import { Essential } from "../../src/catalog/entities/essential.ts"
import { ImportContext } from "../../src/catalog/entities/import-context.ts"
import { ImportError } from "../../src/catalog/entities/import-error.ts"
import type { ImportFile } from "../../src/catalog/entities/import-file.ts"
import { ImportFileReport } from "../../src/catalog/entities/import-file-report.ts"
import { ImportItem } from "../../src/catalog/entities/import-item.ts"
import { ImportReport } from "../../src/catalog/entities/import-report.ts"
import { Level } from "../../src/catalog/entities/level.ts"
import { Material } from "../../src/catalog/entities/material.ts"
import { charLength, type Hash, isHash, parameterize, squish, toText } from "../../src/catalog/entities/ruby-text.ts"
import { Series } from "../../src/catalog/entities/series.ts"
import { Slug } from "../../src/catalog/entities/slug.ts"
import { TaxonomyLookup } from "../../src/catalog/entities/taxonomy-lookup.ts"
import type { ContentTreeWriterPort, CourseNode, ExerciseNode, ReplacedCounts } from "../../src/catalog/ports/content-tree-writer-port.ts"
import { NOT_DRAFT } from "../../src/catalog/ports/content-tree-writer-port.ts"
import { type CourseRepositoryPort, courseKey } from "../../src/catalog/ports/course-repository-port.ts"
import type { EssentialRepositoryPort, PracticeNotion } from "../../src/catalog/ports/essential-repository-port.ts"
import type { ImportFileStorePort } from "../../src/catalog/ports/import-file-store-port.ts"
import type { ImportReportRepositoryPort } from "../../src/catalog/ports/import-report-repository-port.ts"
import type { TaxonomyRepositoryPort } from "../../src/catalog/ports/taxonomy-repository-port.ts"
import type { Importer, ImportWritten } from "../../src/catalog/use-cases/importer.ts"
import { RunImport } from "../../src/catalog/use-cases/run-import.ts"
import { ClassroomPlan, type ClassroomPlanEntry } from "../../src/classroom/entities/classroom-plan.ts"
import type { ClassroomPlanRepositoryPort } from "../../src/classroom/ports/classroom-plan-repository-port.ts"
import type { UserRepositoryPort } from "../../src/identity/ports/user-repository-port.ts"
import { fixedClock } from "../../src/shared/clock.ts"
import type { ContentStatus } from "../../src/shared/content-status.ts"
import { NaturalKey } from "../../src/shared/natural-key.ts"
import { failure, type Result, success } from "../../src/shared/result.ts"
import type { TransactionPort } from "../../src/shared/transaction-port.ts"
import { FakeAuditLog, FakeTransaction, Refused, stub, team } from "../school/fakes.ts"

export const NOW = new Date("2026-09-25T12:00:00Z")

/** Un résultat en une valeur comparable : « ok », ou son code et ses erreurs. */
export const outcome = (result: Result<unknown>): unknown => (result.ok ? "ok" : [result.code, result.errors])
export const codeOf = (result: Result<unknown>): string => (result.ok ? "ok" : result.code)
export const errorsOf = (result: Result<unknown>): Readonly<Record<string, readonly unknown[]>> => (result.ok ? {} : result.errors)
export const okValue = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(`refus inattendu : ${JSON.stringify(result)}`)
  return result.value
}
/** Le premier élément, qui doit exister. */
export const first = <T>(items: readonly T[]): T => at(items, 0)
export const at = <T>(items: readonly T[], index: number): T => {
  const item = items.at(index)
  if (item === undefined) throw new Error(`pas d'élément ${index}`)
  return item
}

const LEVELS = [
  ["6ème", "6eme", "first"],
  ["5ème", "5eme", "first"],
  ["4ème", "4eme", "first"],
  ["3ème", "3eme", "first"],
  ["2nde", "2nde", "second"],
  ["1ère", "1ere", "second"],
  ["Tle", "tle", "second"],
] as const
const PAIRS: Readonly<Record<string, readonly string[]>> = {
  "2nde": ["a", "c"],
  "1ere": ["a1", "a2", "c", "d"],
  tle: ["a1", "a2", "c", "d"],
}

/** Le référentiel de développement (ADR-0034) : niveaux 1 à 7, séries 101 (A) à 105 (D), matières 201 et 202. */
export function taxonomyLookup(): TaxonomyLookup {
  const levels = LEVELS.map(([name, slug, cycle], index) => new Level({ id: index + 1, name, slug, position: index, cycle }))
  const series = ["A", "A1", "A2", "C", "D"].map((name, index) => new Series({ id: index + 101, name, slug: name.toLowerCase() }))
  const materials = [
    new Material({ id: 201, name: "Physique-Chimie", slug: "physique-chimie", shortname: "PC", category: "science" }),
    new Material({ id: 202, name: "Mathématiques", slug: "mathematiques", shortname: "Maths", category: "science" }),
  ]
  const pairs = levels.flatMap((level) =>
    series.filter(({ slug }) => PAIRS[level.slug]?.includes(slug)).map((item) => [level.id, item.id] as const),
  )
  return new TaxonomyLookup({ levels, series, materials, pairs })
}
export const taxonomyPort = (lookup = taxonomyLookup()): TaxonomyRepositoryPort =>
  stub<TaxonomyRepositoryPort>({ lookup: async () => lookup })

type Row = { readonly id: number; readonly slug: string; readonly name: string }
type Rows = { level: Level; series: Series; material: Material }

/**
 * Le référentiel en mémoire, avec les refus de la base : valeur unique déjà prise, ligne utilisée ailleurs (used : « level:2 »,
 * « pair:7:105 »), couple déjà lié. Le slug est dérivé du nom à la création ; une modification écrit l'entité reçue telle quelle.
 */
export class FakeTaxonomy implements TaxonomyRepositoryPort {
  readonly rows: { [Kind in keyof Rows]: Rows[Kind][] }
  readonly pairs: (readonly [levelId: number, seriesId: number, at?: Date])[]
  readonly #used: ReadonlySet<string>

  constructor(
    input: { levels?: Level[]; series?: Series[]; materials?: Material[]; pairs?: [number, number][]; used?: readonly string[] } = {},
  ) {
    this.rows = { level: input.levels ?? [], series: input.series ?? [], material: input.materials ?? [] }
    this.pairs = input.pairs ?? []
    this.#used = new Set(input.used ?? [])
  }

  levels = async () => this.rows.level
  series = async () => this.rows.series
  materials = async () => this.rows.material
  findLevel = async ({ slug }: { slug: string }) => find(this.rows.level, slug)
  findSeries = async ({ slug }: { slug: string }) => find(this.rows.series, slug)
  findMaterial = async ({ slug }: { slug: string }) => find(this.rows.material, slug)

  createLevel = async ({ level }: { level: Level }) =>
    this.#create(this.rows.level, level, ["name", "position"], (key) => new Level({ ...level, ...key }))
  createSeries = async ({ series }: { series: Series }) =>
    this.#create(this.rows.series, series, ["name"], (key) => new Series({ ...series, ...key }))
  createMaterial = async ({ material }: { material: Material }) =>
    this.#create(this.rows.material, material, ["name", "shortname"], (key) => new Material({ ...material, ...key }))

  updateLevel = async ({ level }: { level: Level }) => this.#update(this.rows.level, level, ["name", "position"])
  updateSeries = async ({ series }: { series: Series }) => this.#update(this.rows.series, series, ["name"])
  updateMaterial = async ({ material }: { material: Material }) => this.#update(this.rows.material, material, ["name", "shortname"])

  deleteLevel = async ({ id }: { id: number }) => this.#delete("level", id)
  deleteSeries = async ({ id }: { id: number }) => this.#delete("series", id)
  deleteMaterial = async ({ id }: { id: number }) => this.#delete("material", id)

  async link({ levelId, seriesId, at: linkedAt }: { levelId: number; seriesId: number; at: Date }): Promise<Result> {
    if (this.#pairIndex(levelId, seriesId) >= 0) return failure("conflict", { base: ["already_linked"] })
    this.pairs.push([levelId, seriesId, linkedAt])
    return success()
  }

  async unlink({ levelId, seriesId }: { levelId: number; seriesId: number }): Promise<Result> {
    if (this.#used.has(`pair:${levelId}:${seriesId}`)) return failure("conflict", { base: ["referenced"] })
    this.pairs.splice(this.#pairIndex(levelId, seriesId), 1)
    return success()
  }

  lookup = async () =>
    new TaxonomyLookup({
      levels: this.rows.level,
      series: this.rows.series,
      materials: this.rows.material,
      pairs: this.pairs.map(([levelId, seriesId]) => [levelId, seriesId]),
    })

  #pairIndex(levelId: number, seriesId: number): number {
    return this.pairs.findIndex((pair) => pair[0] === levelId && pair[1] === seriesId)
  }

  #create<T extends Row>(rows: T[], item: T, unique: (keyof T & string)[], build: (key: { id: number; slug: string }) => T): Result<T> {
    const taken = unique.find((field) => rows.some((row) => row[field] === item[field]))
    if (taken !== undefined) return failure("conflict", { [taken]: ["taken"] })

    const slug = Slug.unique(parameterize(item.name), { taken: new Set(rows.map((row) => row.slug)) })
    const created = build({ id: rows.length + 1, slug })
    rows.push(created)
    return success(created)
  }

  #update<T extends Row>(rows: T[], item: T, unique: (keyof T & string)[]): Result<T> {
    const taken = unique.find((field) => rows.some((row) => row.id !== item.id && row[field] === item[field]))
    if (taken !== undefined) return failure("conflict", { [taken]: ["taken"] })

    rows[rows.findIndex((row) => row.id === item.id)] = item
    return success(item)
  }

  #delete(kind: keyof Rows, id: number): Result {
    if (this.#used.has(`${kind}:${id}`)) return failure("conflict", { base: ["referenced"] })
    const rows: Row[] = this.rows[kind]
    rows.splice(
      rows.findIndex((row) => row.id === id),
      1,
    )
    return success()
  }
}
const find = <T extends Row>(rows: readonly T[], slug: string): T | null => rows.find((row) => row.slug === slug) ?? null

/** Le barème en mémoire : save remplace les entrées de mêmes clés. */
export class FakeClassroomPlan implements ClassroomPlanRepositoryPort {
  readonly saves: (readonly ClassroomPlanEntry[])[] = []
  readonly #entries: Map<string, ClassroomPlanEntry>

  constructor(entries: readonly ClassroomPlanEntry[] = []) {
    this.#entries = new Map(entries.map((entry) => [entryKey(entry), entry]))
  }

  async plan(): Promise<ClassroomPlan> {
    return new ClassroomPlan({ entries: [...this.#entries.values()] })
  }

  async save({ entries }: { entries: readonly ClassroomPlanEntry[] }): Promise<void> {
    this.saves.push(entries)
    for (const entry of entries) this.#entries.set(entryKey(entry), entry)
  }
}
const entryKey = ({ schoolType, levelId, seriesId }: ClassroomPlanEntry): string => `${schoolType}:${levelId}:${seriesId}`

type CourseFields = Partial<ConstructorParameters<typeof Course>[0]>
export const course = (fields: CourseFields): Course =>
  new Course({ id: 1, slug: "cours", name: "Cours", levelId: 1, materialId: 201, status: "draft", ...fields })
export const essential = (fields: Partial<ConstructorParameters<typeof Essential>[0]>): Essential =>
  new Essential({ id: 10, slug: "fiche", name: "Fiche", courseId: 1, status: "draft", courseStatus: "published", ...fields })

/** Un rapport en mémoire : prise, progression, fin, comme le repository. */
export class FakeRunReports {
  report: ImportReport
  readonly advances: [status: string, processed: number, formatVersion: number | null][] = []
  finished: Omit<Parameters<ImportReportRepositoryPort["finish"]>[0], "id" | "at"> | null = null

  constructor(input: { kind?: string; status?: ImportReport["status"]; importedById?: number | null; names?: readonly string[] } = {}) {
    const { kind = "schools", status = "queued", importedById = 7, names = ["ecoles.json"] } = input
    this.report = importReport({ kind, status, importedById, files: names.map((name) => new ImportFileReport({ name, byteSize: 1 })) })
  }

  get port(): ImportReportRepositoryPort {
    return stub<ImportReportRepositoryPort>({
      claim: async ({ at: startedAt }) => {
        if (this.report.status !== "queued") return false
        this.#change({ status: "validating", startedAt })
        return true
      },
      find: async () => this.report,
      advance: async ({ status, processedCount, formatVersion }) => {
        this.advances.push([status, processedCount, formatVersion ?? null])
        this.#change({ status, processedCount, formatVersion: formatVersion ?? this.report.formatVersion })
        return true
      },
      finish: async ({ id: _, at: finishedAt, ...written }) => {
        this.finished = written
        const { status, counts, details, errors, files } = written
        this.#change({ status, ...counts, details, importErrors: errors, finishedAt, files: files ?? this.report.files })
        return true
      },
    })
  }

  #change(changes: Partial<ConstructorParameters<typeof ImportReport>[0]>): void {
    this.report = new ImportReport({ ...this.report, ...changes })
  }
}
export const importReport = (fields: Partial<ConstructorParameters<typeof ImportReport>[0]> = {}): ImportReport =>
  new ImportReport({
    id: 1,
    publicId: "rapport1",
    kind: "schools",
    status: "queued",
    formatVersion: null,
    totalCount: 0,
    importedCount: 0,
    skippedCount: 0,
    errorCount: 0,
    processedCount: 0,
    details: {},
    importErrors: [],
    importedById: 7,
    startedAt: null,
    finishedAt: null,
    ...fields,
  })

/** Le moteur réel sur des ports en mémoire ; schemaErrors : programmées, le vrai validateur a son propre test. */
export async function runEngine<Data extends object, Plan>(input: {
  adapter: Importer<Data, Plan>
  reports: FakeRunReports
  files: readonly ImportFile[]
  schemaErrors?: readonly ImportError[]
  actor?: Awaited<ReturnType<UserRepositoryPort["actorFor"]>>
  transaction?: TransactionPort
}) {
  const auditLog = new FakeAuditLog()
  let reads = 0
  const files = stub<ImportFileStorePort>({
    read: async () => {
      reads += 1
      return input.files
    },
  })
  const { actor = team("content"), schemaErrors = [], transaction = new FakeTransaction() } = input
  const engine = new RunImport({
    adapter: input.adapter,
    reports: input.reports.port,
    files,
    schema: { validate: async () => schemaErrors },
    users: stub<UserRepositoryPort>({ actorFor: async () => actor }),
    auditLog,
    transaction,
    clock: fixedClock(NOW),
  })
  const result = await engine.call({ reportId: 1 })
  return { result, reads, audit: auditLog.events }
}

type SchoolPlan = { readonly name: string }

/**
 * Adaptateur factice de type « schools » : éléments { name }, clé = nom normalisé. refused simule un refus de la base (le lot est
 * rejoué), exploding une panne imprévue ; la cible « inconnue » n'existe pas.
 */
export class FakeImporter implements Importer<Record<string, unknown>, SchoolPlan> {
  static readonly NAME_MAX = 150
  readonly written: string[] = []
  writes = 0
  readonly #existing: ReadonlySet<string>
  readonly #refused: readonly string[]
  readonly #exploding: readonly string[]

  constructor(input: { existing?: readonly string[]; refused?: readonly string[]; exploding?: readonly string[] } = {}) {
    this.#existing = new Set((input.existing ?? []).map(NaturalKey.normalize))
    this.#refused = input.refused ?? []
    this.#exploding = input.exploding ?? []
  }

  async resolveTarget({ document }: { document: Hash }): Promise<Result<unknown>> {
    return document.drena === "inconnue" ? failure("not_found") : success(document.drena)
  }

  async prepare({ target }: { target: unknown }): Promise<ImportContext> {
    return new ImportContext({ target, existingKeys: this.#existing, data: {} })
  }

  async validateRoot({ root, path }: { root: unknown; path: string }): Promise<ImportItem<SchoolPlan>> {
    const name = squish(toText(isHash(root) ? root.name : null))
    const max = FakeImporter.NAME_MAX
    const errors = [
      ...(name === "" ? [new ImportError({ path: `${path}.name`, code: "blank" })] : []),
      ...(charLength(name) > max ? [new ImportError({ path: `${path}.name`, code: "too_long", params: { max } })] : []),
    ]
    return new ImportItem({ path, key: NaturalKey.normalize(name), plan: { name }, errors })
  }

  /** Tout le lot ou rien, comme une transaction. */
  async write({ items }: { items: readonly ImportItem<SchoolPlan>[] }): Promise<ImportWritten> {
    this.writes += 1
    const names = items.flatMap(({ plan }) => plan?.name ?? [])
    const exploded = names.find((name) => this.#exploding.includes(name))
    if (exploded !== undefined) throw new Error(`panne imprévue sur ${exploded}`)
    if (names.some((name) => this.#refused.includes(name))) throw new Refused()

    this.written.push(...names)
    return { imported: names.length, details: { classrooms: names.length * 2 } }
  }
}

/** Un refus de l'écrivain quand un contenu n'est plus en brouillon : FakeTransaction le traduit par le nom de sa classe. */
class NotDraft extends Refused {}
if (NotDraft.name !== NOT_DRAFT) throw new Error("le nom de l'erreur doit être celui que le moteur reconnaît")

type StoredLesson = { readonly id: number; readonly slug: string; status: ContentStatus; contents: ContentStatus[]; node: CourseNode }

/**
 * Les leçons en mémoire, vues par les ports cours, notions et écrivain ; comme lui, l'écrivain garde l'id et le slug d'une leçon
 * remplacée, et replaceDraft refuse un contenu publié.
 */
export class FakeLibrary {
  readonly lessons: StoredLesson[] = []
  /** Joué juste avant une écriture : ce qu'un autre fait entre la validation et l'écriture. */
  beforeReplace: () => void = () => undefined

  get courses(): CourseRepositoryPort {
    return stub<CourseRepositoryPort>({
      existingKeys: async () => new Set(this.lessons.map(keyOf)),
      idsByKey: async () => new Map(this.lessons.map((lesson) => [keyOf(lesson), lesson.id])),
      takenSlugs: async () => new Set(this.lessons.map(({ slug }) => slug)),
      statusForUpdate: async ({ id }) => {
        const lesson = this.lessons.find((candidate) => candidate.id === id)
        return lesson ? { course: lesson.status, contents: lesson.contents } : null
      },
    })
  }

  get essentials(): EssentialRepositoryPort {
    return stub<EssentialRepositoryPort>({
      takenSlugs: async () => new Set(this.lessons.flatMap(({ node }) => node.notions.map(({ slug }) => slug))),
      names: async ({ courseId }) => this.#lesson(courseId).node.notions.map(({ name }) => name),
    })
  }

  get writer(): ContentTreeWriterPort {
    return {
      write: async ({ courses = [] }) => {
        const counts = courses.map((node) => {
          const id = this.lessons.length + 1
          this.lessons.push({ id, slug: node.slug ?? "", ...drafts(node) })
          return countsOf(node)
        })
        return { ...sum(counts), courses: courses.length, archived: 0 }
      },
      replaceDraft: async ({ courseId, tree }) => {
        this.beforeReplace()
        const { status, contents } = this.#lesson(courseId)
        if (status !== "draft" || contents.some((content) => content !== "draft")) throw new NotDraft()
        return this.#replace(courseId, tree)
      },
      replaceLesson: async ({ courseId, tree }) => this.#replace(courseId, tree),
      replaceExercises: async ({ courseId, tree }) => {
        const lesson = this.#lesson(courseId)
        const notions = lesson.node.notions.map((notion) => {
          const exercises = tree.notions.find(({ name }) => name === notion.name)?.exercises ?? []
          return { ...notion, exercises }
        })
        lesson.node = { ...lesson.node, notions, exercises: tree.exercises, subjects: tree.subjects }
        return { ...countsOf(lesson.node), essentials: 0 }
      },
    }
  }

  publish(status: ContentStatus = "published"): void {
    for (const lesson of this.lessons) {
      lesson.status = status
      lesson.contents = lesson.contents.map(() => status)
    }
  }

  #lesson(id: number): StoredLesson {
    const lesson = this.lessons.find((candidate) => candidate.id === id)
    if (lesson === undefined) throw new Error(`leçon absente : ${id}`)
    return lesson
  }

  #replace(id: number, tree: CourseNode): ReplacedCounts {
    Object.assign(this.#lesson(id), drafts(tree))
    return countsOf(tree)
  }
}
const keyOf = ({ node }: StoredLesson): string => courseKey(node.name, node)
export const exercisesOf = ({ notions, exercises, subjects }: CourseNode): ExerciseNode[] => [
  ...notions.flatMap((notion) => notion.exercises),
  ...exercises,
  ...subjects.flatMap((subject) => subject.exercises),
]
const drafts = (node: CourseNode) => ({
  status: "draft" as const,
  contents: [...node.notions, ...exercisesOf(node)].map(() => "draft" as const),
  node,
})
function countsOf(node: CourseNode): ReplacedCounts {
  const exercises = exercisesOf(node)
  const questions = exercises.flatMap((exercise) => exercise.questions)
  return {
    courses: 1,
    essentials: node.notions.length,
    exercises: exercises.length,
    questions: questions.length,
    answers: questions.flatMap(({ answers }) => answers).length,
    subjects: node.subjects.length,
  }
}
const sum = (counts: readonly ReplacedCounts[]): ReplacedCounts =>
  counts.reduce(
    (total, added) => ({
      courses: total.courses + added.courses,
      essentials: total.essentials + added.essentials,
      exercises: total.exercises + added.exercises,
      questions: total.questions + added.questions,
      answers: total.answers + added.answers,
      subjects: total.subjects + added.subjects,
    }),
    { courses: 0, essentials: 0, exercises: 0, questions: 0, answers: 0, subjects: 0 },
  )

/** La notion lue par « Je m'entraîne », ou aucune ; asked : la dernière question posée au dépôt. */
export class FakeNotions {
  asked: readonly unknown[] | null = null
  readonly #notion: PracticeNotion | null

  constructor(notion: PracticeNotion | null) {
    this.#notion = notion
  }

  practiceFor: EssentialRepositoryPort["practiceFor"] = async ({ courseSlug, notionSlug, statuses }) => {
    this.asked = [courseSlug, notionSlug, statuses]
    return this.#notion && statuses.includes(this.#notion.status) ? this.#notion : null
  }
}
