import { TaxonomyLookup } from "../../src/catalog/entities/taxonomy-lookup.ts"
import type { TaxonomyRepositoryPort } from "../../src/catalog/ports/taxonomy-repository-port.ts"
import { Assignable } from "../../src/classroom/entities/assignable.ts"
import { Assignment } from "../../src/classroom/entities/assignment.ts"
import { Classroom, type ClassroomFields } from "../../src/classroom/entities/classroom.ts"
import { ClassroomPlan, type ClassroomPlanEntry } from "../../src/classroom/entities/classroom-plan.ts"
import { SessionDays } from "../../src/classroom/entities/session-days.ts"
import {
  type AssignmentRepositoryPort,
  type NewAssignment,
  ResolvedAssignable,
} from "../../src/classroom/ports/assignment-repository-port.ts"
import type { ClassroomPlanRepositoryPort } from "../../src/classroom/ports/classroom-plan-repository-port.ts"
import type { ClassroomRepositoryPort } from "../../src/classroom/ports/classroom-repository-port.ts"
import type { SessionDaysRepositoryPort } from "../../src/classroom/ports/session-days-repository-port.ts"
import type { PushPassPort } from "../../src/communication/ports/push-pass-port.ts"
import type { School } from "../../src/school/entities/school.ts"
import type { SchoolRepositoryPort } from "../../src/school/ports/school-repository-port.ts"
import { failure, type Result, success } from "../../src/shared/result.ts"
import { FakeTransaction, stub, referential as taxonomyReferential } from "../school/fakes.ts"

export {
  actor,
  FakeAuditLog,
  FakeEventLog,
  FakeReports,
  FakeTransaction,
  Refused,
  school,
  stub,
  user,
} from "../school/fakes.ts"

export const YEAR = "2026-2027"
/** Un refus, avec ses erreurs exactes ({} sinon). */
export const refused = failure

export function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`refus inattendu : ${result.code} ${JSON.stringify(result.errors)}`)
  return result.value
}
export const codeOf = (result: Result<unknown>): string => (result.ok ? "ok" : result.code)

export const classroom = (fields: ClassroomFields = {}): Classroom =>
  new Classroom({ id: 7, publicId: "cls-7", name: "2nde A 1", schoolId: 3, levelId: 5, schoolYear: YEAR, ...fields })

export const classroomsOf = (...classrooms: readonly Classroom[]): ClassroomRepositoryPort =>
  stub<ClassroomRepositoryPort>({ findByPublicId: async ({ publicId }) => classrooms.find((row) => row.publicId === publicId) ?? null })

export const schoolsOf = (...schools: readonly School[]): SchoolRepositoryPort =>
  stub<SchoolRepositoryPort>({
    findByPublicId: async ({ publicId }) => schools.find((row) => row.publicId === publicId) ?? null,
    findById: async ({ id }) => schools.find((row) => row.id === id) ?? null,
  })

export const taxonomyOf = (lookup: TaxonomyLookup): TaxonomyRepositoryPort =>
  stub<TaxonomyRepositoryPort>({ lookup: async () => lookup, findLevel: async ({ slug }) => lookup.level(slug) })
export const EMPTY_LOOKUP = new TaxonomyLookup({ levels: [], series: [], materials: [], pairs: [] })

/** Une exception rend au journal son état d'avant le bloc, comme la base ; le refus remonte ensuite. */
export class JournalTransaction extends FakeTransaction {
  readonly #journal: unknown[]

  constructor(journal: unknown[]) {
    super()
    this.#journal = journal
  }

  override async call<T>(block: () => Promise<T>): Promise<T> {
    const before = [...this.#journal]
    try {
      return await super.call(block)
    } catch (error) {
      this.#journal.splice(0, this.#journal.length, ...before)
      throw error
    }
  }
}

export class FakePushPass implements PushPassPort {
  requests = 0

  async request(): Promise<void> {
    this.requests += 1
  }
}

/** Une ligne par jour ; « non renseigné » = aucune ligne. accepts : false, l'enseignant ne déclare plus la classe. */
export class FakeSessionDays implements SessionDaysRepositoryPort {
  readonly writes: unknown[][] = []
  accepts = true
  readonly #stored: Map<string, readonly number[]>

  /** stored : { "enseignant:classe": jours } */
  constructor(stored: Readonly<Record<string, readonly number[]>> = {}) {
    this.#stored = new Map(Object.entries(stored))
  }

  async for({ teacherId, classroomId }: { teacherId: number; classroomId: number }): Promise<SessionDays> {
    return new SessionDays({ weekdays: this.#stored.get(`${teacherId}:${classroomId}`) ?? [] })
  }

  async replace(input: { teacherId: number; classroomId: number; weekdays: readonly number[]; at: Date }): Promise<boolean> {
    if (!this.accepts) return false
    const { teacherId, classroomId, weekdays, at } = input
    this.writes.push([teacherId, classroomId, weekdays, at])
    this.#stored.set(`${teacherId}:${classroomId}`, weekdays)
    return true
  }
}

type Resource = Partial<{ status: string; parentsPublished: boolean; courseLevel: { levelId: number; seriesId: number | null } }>
export const resolved = (id: number, key: string, name: string, levelId: number, resource: Resource = {}): ResolvedAssignable =>
  new ResolvedAssignable({
    assignable: new Assignable({ type: "Exercise", id, key, name }),
    status: "published",
    parentsPublished: true,
    courseLevel: { levelId, seriesId: null },
    ...resource,
  })

/** Comme le repository : l'index partiel refuse, ou écarte dans un envoi, une seconde ligne active pour le même couple. */
export class FakeAssignments implements AssignmentRepositoryPort {
  readonly rows: Assignment[] = []
  readonly resolvedKeys: string[] = []
  batches = 0
  readonly #resources: ReadonlyMap<string, ResolvedAssignable>

  constructor(resources: readonly ResolvedAssignable[]) {
    this.#resources = new Map(resources.map((resource) => [resource.assignable.key, resource]))
  }

  async resolveAssignable({ key }: { type: string; key: string }): Promise<ResolvedAssignable | null> {
    this.resolvedKeys.push(key)
    return this.#resources.get(key) ?? null
  }

  async activeFor(input: { classroomId: number; assignable: Assignable }): Promise<Assignment | null> {
    return this.#active(input)
  }

  async create({ assignment }: { assignment: NewAssignment }): Promise<Result<Assignment>> {
    if (this.#active(assignment)) return failure("conflict", { base: ["already_assigned"] })
    return success(this.#write(assignment))
  }

  async createBatch({ assignments }: { assignments: readonly NewAssignment[] }): ReturnType<AssignmentRepositoryPort["createBatch"]> {
    this.batches += 1
    const created: Assignment[] = []
    const skipped: Assignable[] = []
    for (const assignment of assignments) {
      if (this.#active(assignment)) skipped.push(assignment.assignable)
      else created.push(this.#write(assignment))
    }
    return success({ created, skipped })
  }

  async archive({ id, at }: { id: number; archivedById: number; at: Date }): Promise<void> {
    const index = this.rows.findIndex((row) => row.id === id)
    const row = this.rows[index]
    if (row) this.rows[index] = new Assignment({ ...row, status: "archived", archivedAt: at })
  }

  async findByPublicId({ publicId }: { publicId: string }): Promise<Assignment | null> {
    return this.rows.find((row) => row.publicId === publicId) ?? null
  }

  async archiveAllByTeacherInSchool(): Promise<number> {
    throw new Error("aucun cas de ce contexte ne retire toutes les assignations")
  }

  #active({ classroomId, assignable }: { classroomId: number; assignable: Assignable }): Assignment | null {
    return this.rows.find((row) => row.classroomId === classroomId && row.assignable.id === assignable.id && row.isActive) ?? null
  }

  #write(assignment: NewAssignment): Assignment {
    const id = this.rows.length + 1
    const written = new Assignment({ ...assignment, id, publicId: `asg${id}` })
    this.rows.push(written)
    return written
  }
}

/** Le référentiel de développement et son barème : 77 classes au public, 38 au privé. */
export function referential(options: Parameters<typeof taxonomyReferential>[0] = {}): { lookup: TaxonomyLookup; plan: ClassroomPlan } {
  const { lookup, entries } = taxonomyReferential(options)
  return { lookup, plan: new ClassroomPlan({ entries }) }
}

/** Le barème en mémoire : compte les lectures, garde les écritures. */
export class FakeClassroomPlan implements ClassroomPlanRepositoryPort {
  reads = 0
  readonly saved: { entries: readonly ClassroomPlanEntry[]; at: Date }[] = []
  #plan: ClassroomPlan

  constructor(plan: ClassroomPlan) {
    this.#plan = plan
  }

  async plan(): Promise<ClassroomPlan> {
    this.reads += 1
    return this.#plan
  }

  async save(input: { entries: readonly ClassroomPlanEntry[]; at: Date }): Promise<void> {
    this.saved.push(input)
    this.#plan = new ClassroomPlan({ entries: [...this.#plan.entries, ...input.entries] })
  }
}
