import { Errors } from "../../shared/errors.ts"
import { charLength, presence, squish } from "../../shared/natural-key.ts"
import { NationalCode } from "../entities/national-code.ts"
import { School } from "../entities/school.ts"

type Field = string | null | undefined

/** Fiche d'un établissement, saisie par l'équipe. */
export class SchoolInput {
  static readonly modelKey = "dtos/school/school_input"

  readonly drenaPublicId: string | null
  readonly name: string
  readonly sigle: string | null
  readonly schoolType: string | null
  readonly status: string | null
  readonly cycle: string | null
  /** Facultatif, 6 chiffres (ADR-0063). */
  readonly nationalCode: string | null
  readonly errors = new Errors()

  constructor(attributes: {
    drenaPublicId?: Field
    name?: Field
    sigle?: Field
    schoolType?: Field
    status?: Field
    cycle?: Field
    nationalCode?: Field
  }) {
    this.drenaPublicId = attributes.drenaPublicId ?? null
    this.name = squish(attributes.name ?? "")
    this.sigle = presence(squish(attributes.sigle ?? ""))
    this.schoolType = attributes.schoolType ?? null
    this.status = attributes.status ?? null
    this.cycle = attributes.cycle ?? null
    this.nationalCode = NationalCode.normalize(attributes.nationalCode)
    this.#validate()
  }

  #validate(): void {
    const { errors } = this
    if (!presence(this.drenaPublicId)) errors.add("drena_public_id", "blank")
    if (!this.name) errors.add("name", "blank")
    if (charLength(this.name) > School.NAME_MAX) errors.add("name", { code: "too_long", count: School.NAME_MAX })
    if (charLength(this.sigle ?? "") > School.SIGLE_MAX) errors.add("sigle", { code: "too_long", count: School.SIGLE_MAX })
    if (!School.SCHOOL_TYPES.includes(this.schoolType ?? "")) errors.add("school_type", "inclusion")
    if (!School.STATUSES.includes(this.status ?? "")) errors.add("status", "inclusion")
    if (!School.CYCLES.includes(this.cycle ?? "")) errors.add("cycle", "inclusion")
    if (this.nationalCode !== null && !NationalCode.isValid(this.nationalCode)) errors.add("national_code", "invalid")
  }

  get isValid(): boolean {
    return this.errors.empty
  }

  /** La DRENA reste à part : le use case la résout par son public_id avant de construire l'entité. */
  toH(): Pick<SchoolInput, "name" | "sigle" | "schoolType" | "status" | "cycle" | "nationalCode"> {
    const { name, sigle, schoolType, status, cycle, nationalCode } = this
    return { name, sigle, schoolType, status, cycle, nationalCode }
  }
}
