import { Errors } from "../../shared/errors.ts"
import { charLength, presence, squish } from "../../shared/natural-key.ts"
import { UNSET } from "./unset.ts"

export type SchoolAttributes = {
  readonly id?: number | null
  readonly publicId?: string | null
  readonly drenaId?: number | null
  readonly name?: string | null
  readonly sigle?: string | null
  readonly schoolType?: string | null
  readonly cycle?: string | null
  readonly status?: string | null
  readonly schoolCode?: string | null
  readonly nationalCode?: string | null
}

/** Établissement. Un champ non fourni vaut null (un statut absent vaut « active ») ; type, cycle et statut restent du texte : errors les juge. */
export class School {
  static readonly SCHOOL_TYPES: readonly string[] = ["public", "private", "mixed"]
  static readonly CYCLES: readonly string[] = ["first", "both"]
  static readonly STATUSES: readonly string[] = ["draft", "active", "inactive"]
  static readonly NAME_MAX = 150
  static readonly SIGLE_MAX = 20

  readonly id: number
  readonly publicId: string
  readonly drenaId: number
  readonly name: string
  readonly sigle: string | null
  readonly schoolType: string
  readonly schoolCode: string
  readonly nationalCode: string | null
  cycle: string
  status: string

  constructor(attributes: SchoolAttributes) {
    this.id = attributes.id ?? UNSET
    this.publicId = attributes.publicId ?? UNSET
    this.drenaId = attributes.drenaId ?? UNSET
    this.name = typeof attributes.name === "string" ? squish(attributes.name) : UNSET
    this.sigle = presence(squish(attributes.sigle ?? ""))
    this.schoolType = attributes.schoolType ?? UNSET
    this.schoolCode = attributes.schoolCode ?? UNSET
    this.nationalCode = attributes.nationalCode ?? null
    this.cycle = attributes.cycle ?? UNSET
    this.status = attributes.status ?? "active"
  }

  /** Un établissement mixte suit le barème du privé (ADR-0030). */
  get planType(): "public" | "private" {
    return this.schoolType === "public" ? "public" : "private"
  }

  get isFirstCycleOnly(): boolean {
    return this.cycle === "first"
  }

  get isActive(): boolean {
    return this.status === "active"
  }

  get errors(): Errors {
    const errors = new Errors()
    if (!presence(this.name)) errors.add("name", "blank")
    else if (charLength(this.name) > School.NAME_MAX) errors.add("name", { code: "too_long", count: School.NAME_MAX })
    if (charLength(this.sigle ?? "") > School.SIGLE_MAX) errors.add("sigle", { code: "too_long", count: School.SIGLE_MAX })
    if (this.drenaId === null) errors.add("drena_id", "blank")
    if (!School.SCHOOL_TYPES.includes(this.schoolType)) errors.add("school_type", "inclusion")
    if (!School.CYCLES.includes(this.cycle)) errors.add("cycle", "inclusion")
    if (!School.STATUSES.includes(this.status)) errors.add("status", "inclusion")
    return errors
  }

  get isValid(): boolean {
    return this.errors.empty
  }
}
