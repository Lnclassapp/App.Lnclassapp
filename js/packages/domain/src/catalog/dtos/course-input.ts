import type { Errors } from "../../shared/errors.ts"
import { Course } from "../entities/course.ts"
import { presence, squish, strip } from "../entities/ruby-text.ts"
import { Validation } from "../entities/validation.ts"

type Field = string | null | undefined

const slugOf = (value: Field): string | null => presence(strip(value ?? ""))

/** Saisie d'un cours, création et modification : référentiel par slugs, contenu HTML de l'éditeur (assaini au rendu). */
export class CourseInput {
  static readonly modelKey = "dtos/catalog/course_input"

  /** La casse saisie est gardée. */
  readonly name: string
  readonly subtitle: string | null
  readonly levelSlug: string | null
  readonly seriesSlug: string | null
  readonly materialSlug: string | null
  readonly content: string
  readonly errors: Errors

  constructor(
    attributes: { name?: Field; subtitle?: Field; levelSlug?: Field; seriesSlug?: Field; materialSlug?: Field; content?: Field } = {},
  ) {
    this.name = squish(attributes.name ?? "")
    this.subtitle = presence(squish(attributes.subtitle ?? ""))
    this.levelSlug = slugOf(attributes.levelSlug)
    this.seriesSlug = slugOf(attributes.seriesSlug)
    this.materialSlug = slugOf(attributes.materialSlug)
    this.content = attributes.content ?? ""
    this.errors = new Validation()
      .text("name", this.name, Course.NAME_MAX)
      .atMost("subtitle", this.subtitle, Course.SUBTITLE_MAX)
      .present("level_slug", this.levelSlug)
      .present("material_slug", this.materialSlug).errors
  }

  get isValid(): boolean {
    return this.errors.empty
  }
}
