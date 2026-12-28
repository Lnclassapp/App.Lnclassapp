import type { Event } from "../../src/analytics/entities/event.ts"
import type { EventLogPort } from "../../src/analytics/ports/event-log-port.ts"
import type { ImportError } from "../../src/catalog/entities/import-error.ts"
import { ImportReport, type ImportStatus } from "../../src/catalog/entities/import-report.ts"
import { Level } from "../../src/catalog/entities/level.ts"
import { Series } from "../../src/catalog/entities/series.ts"
import { TaxonomyLookup } from "../../src/catalog/entities/taxonomy-lookup.ts"
import type { ImportFileStorePort } from "../../src/catalog/ports/import-file-store-port.ts"
import type { ImportCounts, ImportReportRepositoryPort } from "../../src/catalog/ports/import-report-repository-port.ts"
import type { Importer } from "../../src/catalog/use-cases/importer.ts"
import { RunImport } from "../../src/catalog/use-cases/run-import.ts"
import type { ClassroomPlanEntry } from "../../src/classroom/entities/classroom-plan.ts"
import { ClassroomPlan } from "../../src/classroom/entities/classroom-plan.ts"
import { ClassroomPlanDefaults } from "../../src/classroom/entities/classroom-plan-defaults.ts"
import type { ClassroomRepositoryPort, GeneratedClassroomRow } from "../../src/classroom/ports/classroom-repository-port.ts"
import { Actor, type ActorFields } from "../../src/identity/entities/actor.ts"
import { User, type UserFields } from "../../src/identity/entities/user.ts"
import type { AuditEntry, AuditLogPort } from "../../src/identity/ports/audit-log-port.ts"
import type { TeacherMaterialRepositoryPort } from "../../src/identity/ports/teacher-material-repository-port.ts"
import type { UserRepositoryPort } from "../../src/identity/ports/user-repository-port.ts"
import { JoinRequest } from "../../src/school/entities/join-request.ts"
import { School, type SchoolAttributes } from "../../src/school/entities/school.ts"
import { Staff, type StaffAttributes } from "../../src/school/entities/staff.ts"
import type { JoinRequestRepositoryPort } from "../../src/school/ports/join-request-repository-port.ts"
import type { SchoolRepositoryPort } from "../../src/school/ports/school-repository-port.ts"
import { fixedClock } from "../../src/shared/clock.ts"
import { NaturalKey } from "../../src/shared/natural-key.ts"
import { failure, type Result, success } from "../../src/shared/result.ts"
import type { TransactionPort } from "../../src/shared/transaction-port.ts"

/** Un port dont le cas ne lit que ces méthodes ; toute autre casse le test. */
export const stub = <Port>(methods: Partial<Port>): Port => methods as Port

const DAY_MS = 86_400_000
export const daysBefore = (at: Date, days: number): Date => new Date(at.getTime() - days * DAY_MS)
export const secondsAfter = (at: Date, seconds: number): Date => new Date(at.getTime() + seconds * 1000)

export const actor = (fields: ActorFields): Actor => new Actor(fields)
export const team = (teamRole = "admin", userId = 7): Actor => actor({ userId, role: "team", teamRole })
export const direction = (fields: Partial<ActorFields> = {}): Actor =>
  actor({ userId: 7, role: "school_admin", schoolId: 31, staffPosition: "head", ...fields })
export const teacher = (fields: Partial<ActorFields> = {}): Actor => actor({ userId: 7, role: "teacher", ...fields })
export const student = (): Actor => actor({ userId: 8, role: "student" })

export const school = (attributes: SchoolAttributes = {}): School =>
  new School({ id: 31, publicId: "sch-lca", drenaId: 1, name: "Lycée Classique", schoolType: "public", cycle: "both", ...attributes })
export const user = (fields: Partial<UserFields> & { id: number }): User =>
  new User({ publicId: `u${fields.id}`, role: "teacher", firstName: "Awa", lastName: "Koné", ...fields })
export const joinRequest = (attributes: Partial<JoinRequest> = {}): JoinRequest =>
  new JoinRequest({ id: 5, publicId: "req-5", teacherId: 41, schoolId: 31, status: "pending", teacherName: "Awa Koné", ...attributes })

export const staff = (attributes: Partial<StaffAttributes> & { userId: number }): Staff =>
  new Staff({
    userPublicId: `u${attributes.userId}`,
    schoolId: 31,
    joinedVia: "code",
    joinedAt: new Date("2026-09-10T09:00:00Z"),
    archivedAt: null,
    archivedById: null,
    position: "deputy",
    ...attributes,
  })

/** Un refus simulé par un faux repository : une valeur déjà prise, ou une autre contrainte de la base. */
export class Refused extends Error {}
export class OtherRefusal extends Error {}

/** Exécute le bloc ; attempt traduit un refus simulé en conflict write_failed ; toute autre exception remonte. */
export class FakeTransaction implements TransactionPort {
  calls = 0
  attempts = 0
  readonly #snapshot: () => () => void

  /** snapshot : garde l'état d'un faux et rend de quoi le remettre ; une exception du bloc l'appelle, comme un ROLLBACK. */
  constructor(snapshot: () => () => void = () => () => undefined) {
    this.#snapshot = snapshot
  }

  call<T>(block: () => Promise<T>): Promise<T> {
    this.calls += 1
    return this.#run(block)
  }

  async attempt<T>(block: () => Promise<T>): Promise<Result<T>> {
    const written = await this.attemptWithCause(block)
    return written.ok ? written : failure("conflict", { base: ["write_failed"] })
  }

  async attemptWithCause<T>(block: () => Promise<T>): Promise<Result<T>> {
    this.attempts += 1
    try {
      return success(await this.#run(block))
    } catch (error) {
      if (!(error instanceof Refused || error instanceof OtherRefusal)) throw error
      const cause = error instanceof Refused ? "collision" : "other"
      return failure("conflict", { base: ["write_failed"], cause: [cause], exception: [error.constructor.name] })
    }
  }

  async #run<T>(block: () => Promise<T>): Promise<T> {
    const restore = this.#snapshot()
    try {
      return await block()
    } catch (error) {
      restore()
      throw error
    }
  }
}

export class FakeAuditLog implements AuditLogPort {
  readonly events: AuditEntry[] = []
  /** Les lignes écrites en un seul INSERT. */
  readonly many: AuditEntry[] = []

  async record(entry: AuditEntry): Promise<boolean> {
    this.events.push(entry)
    return true
  }

  async recordMany({ entries }: { entries: readonly AuditEntry[] }): Promise<number> {
    this.many.push(...entries)
    return entries.length
  }

  async eraseIpsBefore(): Promise<number> {
    return 0
  }
}

/** Garde les événements, ignore un doublon (name, dedupKey) comme le repository. */
export class FakeEventLog implements EventLogPort {
  readonly events: Event[] = []
  /** Le prochain record échoue : false, rien n'est gardé. */
  failNext = false

  async record({ event }: { event: Event }): Promise<boolean> {
    if (this.failNext) {
      this.failNext = false
      return false
    }
    this.#write(event)
    return true
  }

  async recordMany({ events }: { events: readonly Event[] }): Promise<number> {
    return events.filter((event) => this.#write(event)).length
  }

  named(name: string): Event[] {
    return this.events.filter((event) => event.name === name)
  }

  #write(event: Event): boolean {
    if (event.dedupKey !== null && this.events.some(({ name, dedupKey }) => name === event.name && dedupKey === event.dedupKey))
      return false
    this.events.push(event)
    return true
  }
}

/** approve et reject ne décident qu'une demande en attente, comme l'UPDATE conditionnel du repository. */
export class FakeJoinRequests implements JoinRequestRepositoryPort {
  readonly writes: unknown[][] = []
  readonly #requests: Map<string, JoinRequest>
  /** La lecture montre la demande encore en attente alors qu'un autre vient de la décider. */
  staleReads = false

  constructor(...requests: JoinRequest[]) {
    this.#requests = new Map(requests.map((request) => [request.publicId, request]))
  }

  async findByPublicId({ publicId }: { publicId: string }): Promise<JoinRequest | null> {
    const request = this.#requests.get(publicId) ?? null
    return request && this.staleReads ? withStatus(request, "pending") : request
  }

  async approve(input: { id: number; decidedById: number | null; via: string; at: Date }): Promise<Result> {
    return this.#decide(input.id, "approved", ["approve", input.id, input.decidedById, input.via, input.at])
  }

  async reject(input: { id: number; decidedById: number; at: Date }): Promise<Result> {
    return this.#decide(input.id, "rejected", ["reject", input.id, input.decidedById, input.at])
  }

  async create(): Promise<Result<JoinRequest>> {
    throw new Error("aucun cas ne crée de demande")
  }

  async pendingFor({ teacherId }: { teacherId: number }): Promise<JoinRequest | null> {
    return [...this.#requests.values()].find((request) => request.teacherId === teacherId && request.isPending) ?? null
  }

  #decide(id: number, status: string, write: unknown[]): Result {
    const request = [...this.#requests.values()].find((candidate) => candidate.id === id)
    if (!request?.isPending) return failure("conflict", { base: ["already_decided"] })

    this.#requests.set(request.publicId, withStatus(request, status))
    this.writes.push(write)
    return success()
  }
}

const withStatus = ({ id, publicId, teacherId, schoolId, teacherName }: JoinRequest, status: string): JoinRequest =>
  new JoinRequest({ id, publicId, teacherId, schoolId, teacherName, status })

export class FakeTeacherMaterials implements TeacherMaterialRepositoryPort {
  readonly calls: unknown[][] = []

  async materialIdsFor(): Promise<number[]> {
    return []
  }

  async replace(): Promise<boolean> {
    return true
  }

  async inherit(input: { teacherId: number; schoolId: number; fromSchoolId: number | null; at: Date }): Promise<boolean> {
    this.calls.push(["inherit", input.teacherId, input.schoolId, input.fromSchoolId, input.at])
    return true
  }
}

const LEVELS = ["6ème", "5ème", "4ème", "3ème", "2nde", "1ère", "Tle"]
const LEVEL_SLUGS = ["6eme", "5eme", "4eme", "3eme", "2nde", "1ere", "tle"]
const SERIES = ["A", "C", "A1", "A2", "D"]
const SERIES_BY_LEVEL: Readonly<Record<string, readonly string[]>> = {
  "2nde": ["a", "c"],
  "1ere": ["a1", "a2", "c", "d"],
  tle: ["a1", "a2", "c", "d"],
}

/**
 * Le référentiel de développement (ADR-0034) et le barème repris de l'ancien (ADR-0058) : 77 classes au public, 38 au privé.
 * unlinked : couples « niveau/série » retirés du référentiel ; undefinedSeries : série liée à la Tle, sans ligne au barème.
 */
export function referential({
  unlinked = [],
  undefinedSeries = null,
}: {
  unlinked?: readonly string[]
  undefinedSeries?: string | null
} = {}): {
  lookup: TaxonomyLookup
  entries: readonly ClassroomPlanEntry[]
} {
  const levels = LEVELS.map(
    (name, index) =>
      new Level({ id: index + 1, slug: LEVEL_SLUGS[index] ?? "", name, position: index + 1, cycle: index < 4 ? "first" : "second" }),
  )
  const series = SERIES.map((name, index) => new Series({ id: index + 1, slug: name.toLowerCase(), name }))
  const pairs = levels.flatMap((level) =>
    (SERIES_BY_LEVEL[level.slug] ?? []).flatMap((slug) => series.filter((item) => item.slug === slug).map((item) => ({ level, item }))),
  )
  const lines = [...levels.filter((level) => level.isFirstCycle).map((level) => ({ level, item: null })), ...pairs]
  const entries = lines.flatMap(({ level, item }): ClassroomPlanEntry[] => {
    const counts = ClassroomPlanDefaults.countsFor({ level, series: item })
    if (counts === null) return []
    return ClassroomPlan.SCHOOL_TYPES.map((schoolType) => ({
      schoolType,
      levelId: level.id,
      seriesId: item?.id ?? null,
      count: counts[schoolType],
    }))
  })
  const linked = pairs
    .filter(({ level, item }) => !unlinked.includes(`${level.slug}/${item.slug}`))
    .map(({ level, item }): [number, number] => [level.id, item.id])
  if (undefinedSeries !== null) {
    series.push(new Series({ id: 99, slug: undefinedSeries.toLowerCase(), name: undefinedSeries }))
    linked.push([7, 99])
  }
  return { lookup: new TaxonomyLookup({ levels, series, materials: [], pairs: linked }), entries }
}

/** Écoles et classes en mémoire, pour l'import et la réparation du second cycle ; snapshot les remet après un refus. */
export class FakeSchoolStore {
  rows: SchoolAttributes[] = []
  classrooms: GeneratedClassroomRow[] = []
  /** L'ensemble rendu à l'adaptateur, qui le complète. */
  takenCodes = new Set<string>()
  /** La base refuse les classes de cette école, à chaque fois. */
  fragile: string | null = null
  /** La base refuse l'école elle-même. */
  refusesUpdates = false

  add(attributes: SchoolAttributes): number {
    const id = this.rows.length + 1
    this.rows.push({ id, publicId: `sch-${id}`, drenaId: 1, schoolType: "public", cycle: "both", status: "active", ...attributes })
    return id
  }

  named(name: string): SchoolAttributes | undefined {
    return this.rows.find((row) => row.name === name)
  }

  classroomsOf(name: string): GeneratedClassroomRow[] {
    return this.classrooms.filter(({ schoolId }) => schoolId === this.named(name)?.id)
  }

  readonly snapshot = (): (() => void) => {
    const { rows, classrooms } = this
    const before = { rows: [...rows], classrooms: [...classrooms] }
    return () => Object.assign(this, before)
  }

  readonly schools = stub<SchoolRepositoryPort>({
    takenNationalCodes: async () => new Set(this.rows.flatMap(({ nationalCode }) => nationalCode ?? [])),
    takenSchoolCodes: async () => {
      this.takenCodes = new Set(this.rows.flatMap(({ schoolCode }) => schoolCode ?? []))
      return this.takenCodes
    },
    existingKeys: async () => this.rows.map(({ drenaId, name }) => [drenaId ?? 0, NaturalKey.normalize(name ?? "")] as const),
    insertMany: async ({ rows }) => rows.map((row) => ({ ...row, id: this.add(row) })),
    firstCycleAfter: async ({ afterId, limit }) =>
      this.rows
        .filter(({ id, cycle, status }) => (id ?? 0) > afterId && cycle === "first" && status === "active")
        .slice(0, limit)
        .map((row) => new School(row)),
    update: async ({ school: written }) => {
      if (this.refusesUpdates) return failure("conflict")
      this.rows = this.rows.map((row) => (row.id === written.id ? { ...row, cycle: written.cycle } : row))
      return success(written)
    },
  })

  readonly classroomRepository = stub<ClassroomRepositoryPort>({
    insertGenerated: async ({ rows }) => {
      const refused = this.fragile !== null && rows.some(({ schoolId }) => schoolId === this.named(this.fragile ?? "")?.id)
      if (refused) throw new Refused("refus simulé")
      this.classrooms.push(...rows)
      return rows.length
    },
    namesIn: async ({ schoolId, schoolYear }) =>
      new Set(this.classrooms.filter((row) => row.schoolId === schoolId && row.schoolYear === schoolYear).map(({ name }) => name)),
  })
}

/** Un seul rapport, id 1, « rapport1 », lancé par le compte 7. claim, resume, advance et finish refusent comme les UPDATE conditionnels. */
export class FakeReports {
  report: ImportReport
  /** Les processedCount acceptés. */
  readonly advances: number[] = []
  finished: { status: string; counts: ImportCounts; details: object; errors: unknown[] } | null = null
  readonly #options: { advanceRefusedAfter?: number; finishRefused?: boolean }

  constructor(
    kind: string,
    {
      status = "queued",
      details = {},
      createdAt = null,
      ...options
    }: { status?: ImportStatus; details?: object; createdAt?: Date | null; advanceRefusedAfter?: number; finishRefused?: boolean } = {},
  ) {
    const counts = { totalCount: 0, importedCount: 0, skippedCount: 0, errorCount: 0, processedCount: 0 }
    this.report = new ImportReport({
      id: 1,
      publicId: "rapport1",
      kind,
      status,
      formatVersion: null,
      ...counts,
      details: { ...details },
      importErrors: [],
      importedById: 7,
      startedAt: null,
      finishedAt: null,
      createdAt,
    })
    this.#options = options
  }

  readonly port = stub<ImportReportRepositoryPort>({
    find: async () => this.report,
    claim: async () => this.#move(["queued"], "validating"),
    resume: async () => this.#move(["validating", "importing"], "validating"),
    advance: async ({ status, processedCount }) => {
      if (this.advances.length === this.#options.advanceRefusedAfter) return false
      this.advances.push(processedCount)
      return this.#move(["validating", "importing"], status)
    },
    finish: async ({ status, counts, details, errors }) => {
      if (this.#options.finishRefused || !this.#move(["validating", "importing"], status)) return false
      this.finished = { status, counts, details, errors: errors.map(({ path, code, params }: ImportError) => ({ path, code, params })) }
      return true
    },
  })

  #move(from: readonly ImportStatus[], status: ImportStatus): boolean {
    if (!from.includes(this.report.status)) return false
    this.report = new ImportReport({ ...this.report, status })
    return true
  }
}

/** Un import complet par le vrai moteur, sans contrôle de schéma ; → le bilan écrit au rapport. */
export async function runImport<Data extends object, Plan>(
  adapter: Importer<Data, Plan>,
  { kind, document, at, transaction = new FakeTransaction() }: { kind: string; document: object; at: Date; transaction?: FakeTransaction },
) {
  const reports = new FakeReports(kind)
  const engine = new RunImport({
    adapter,
    reports: reports.port,
    files: stub<ImportFileStorePort>({ read: async () => [{ name: `${kind}.json`, content: JSON.stringify(document) }] }),
    schema: { validate: async () => [] },
    users: stub<UserRepositoryPort>({ actorFor: async () => team() }),
    auditLog: new FakeAuditLog(),
    transaction,
    clock: fixedClock(at),
  })
  await engine.call({ reportId: 1 })
  if (reports.finished === null) throw new Error("import sans fin")
  const { status, counts, details, errors } = reports.finished
  const { totalCount, importedCount, skippedCount, errorCount } = counts
  return { status, counts: [totalCount, importedCount, skippedCount, errorCount], details, errors }
}
