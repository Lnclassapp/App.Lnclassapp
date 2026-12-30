import type { Errors } from "../../shared/errors.ts"
import { squish } from "../entities/ruby-text.ts"
import { Series } from "../entities/series.ts"
import { Validation } from "../entities/validation.ts"

/** Saisie d'une série, création et renommage. */
export class SeriesInput {
  static readonly modelKey = "dtos/catalog/series_input"

  readonly name: string
  readonly errors: Errors

  constructor(attributes: { name?: string | null | undefined } = {}) {
    this.name = squish(attributes.name ?? "")
    this.errors = new Validation().text("name", this.name, Series.NAME_MAX).errors
  }

  get isValid(): boolean {
    return this.errors.empty
  }
}
