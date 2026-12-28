import { Errors } from "../../shared/errors.ts"
import { StaffPosition } from "../entities/staff-position.ts"

/** La fonction choisie pour une direction (ADR-0092). */
export class StaffPositionInput {
  static readonly modelKey = "dtos/school/staff_position_input"

  readonly position: string | null
  readonly errors = new Errors()

  constructor(attributes: { position?: string | null | undefined }) {
    this.position = attributes.position ?? null
    // Une valeur inconnue se dit comme une absence.
    if (!StaffPosition.isValid(this.position)) this.errors.add("position", "blank")
  }

  get isValid(): boolean {
    return this.errors.empty
  }
}
