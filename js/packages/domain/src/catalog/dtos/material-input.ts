import type { Errors } from "../../shared/errors.ts"
import { Material } from "../entities/material.ts"
import { squish } from "../entities/ruby-text.ts"
import { Validation } from "../entities/validation.ts"

/** Saisie d'une matière ; espaces resserrés, casse gardée. */
export class MaterialInput {
  static readonly modelKey = "dtos/catalog/material_input"

  readonly name: string
  readonly shortname: string
  readonly category: string | null
  readonly errors: Errors

  constructor(
    attributes: { name?: string | null | undefined; shortname?: string | null | undefined; category?: string | null | undefined } = {},
  ) {
    this.name = squish(attributes.name ?? "")
    this.shortname = squish(attributes.shortname ?? "")
    this.category = attributes.category ?? null
    // Aucune catégorie par défaut : c'est elle, jamais le nom, qui donne sa couleur et son icône à la matière.
    this.errors = new Validation()
      .text("name", this.name, Material.NAME_MAX)
      .text("shortname", this.shortname, Material.SHORTNAME_MAX)
      .included("category", this.category, Material.CATEGORIES).errors
  }

  get isValid(): boolean {
    return this.errors.empty
  }
}
