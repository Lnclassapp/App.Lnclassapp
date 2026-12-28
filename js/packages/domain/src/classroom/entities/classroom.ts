import { Validated } from "../../identity/validation.ts"
import { squish } from "../../shared/natural-key.ts"
import { validateIntegerIn } from "../integer-attribute.ts"
import { SchoolYear } from "./school-year.ts"

const STATUSES = ["active", "archived"] as const
export type ClassroomStatus = (typeof STATUSES)[number]

export type ClassroomFields = {
  readonly id?: number | null
  readonly publicId?: string | null
  readonly schoolId?: number | null
  readonly levelId?: number | null
  readonly seriesId?: number | null
  readonly name?: string | null
  readonly schoolYear?: string | null
  readonly status?: string | null
  readonly archivedAt?: Date | null
  readonly maxStudents?: number | null
  readonly linkToken?: string | null
  readonly joinCode?: string | null
  readonly teacherIds?: readonly number[]
  readonly activeStudentsCount?: number
}

/** Une classe d'une école pour une année scolaire, avec ses enseignants et son effectif actif (ADR-0030, 0041, 0085, 0109). */
export class Classroom extends Validated {
  static readonly modelKey = "entities/classroom/classroom"
  static readonly STATUSES = STATUSES
  static readonly NAME_MAX = 15
  static readonly MAX_STUDENTS = 80
  static readonly MAX_STUDENTS_LIMIT = 150

  readonly name: string
  readonly seriesId: number | null
  readonly status: string
  readonly archivedAt: Date | null
  readonly maxStudents: number
  readonly linkToken: string | null
  readonly joinCode: string | null
  readonly teacherIds: readonly number[]
  readonly activeStudentsCount: number
  readonly #fields: ClassroomFields

  constructor(fields: ClassroomFields = {}) {
    super()
    this.#fields = fields
    this.name = squish(fields.name ?? "")
    this.seriesId = fields.seriesId ?? null
    this.status = fields.status ?? "active"
    this.archivedAt = fields.archivedAt ?? null
    this.maxStudents = fields.maxStudents ?? Classroom.MAX_STUDENTS
    this.linkToken = fields.linkToken ?? null
    this.joinCode = fields.joinCode ?? null
    this.teacherIds = fields.teacherIds ?? []
    this.activeStudentsCount = fields.activeStudentsCount ?? 0
  }

  /** Une classe à créer n'a pas encore d'id ni de public_id : les lire est une faute de programmation. */
  get id(): number {
    return given(this.#fields.id, "id")
  }

  get publicId(): string {
    return given(this.#fields.publicId, "public_id")
  }

  get schoolId(): number {
    return given(this.#fields.schoolId, "school_id")
  }

  get levelId(): number {
    return given(this.#fields.levelId, "level_id")
  }

  get schoolYear(): string {
    return given(this.#fields.schoolYear, "school_year")
  }

  get isActive(): boolean {
    return this.status === "active"
  }

  get isArchived(): boolean {
    return this.status === "archived"
  }

  get isFull(): boolean {
    return this.activeStudentsCount >= this.maxStudents
  }

  protected validate(): void {
    this.requirePresence("name", this.name)
    if ([...this.name].length > Classroom.NAME_MAX) this.errors.add("name", { code: "too_long", count: Classroom.NAME_MAX })
    if (this.#fields.schoolId == null) this.errors.add("school_id", "blank")
    if (this.#fields.levelId == null) this.errors.add("level_id", "blank")
    this.requireInclusion("status", this.status, STATUSES)
    validateIntegerIn(this.errors, "max_students", this.maxStudents, 1, Classroom.MAX_STUDENTS_LIMIT)
    if (!SchoolYear.isValid(this.#fields.schoolYear)) this.errors.add("school_year", "invalid")
  }
}

function given<T>(value: T | null | undefined, field: string): T {
  if (value == null) throw new Error(`classe sans ${field}`)
  return value
}
