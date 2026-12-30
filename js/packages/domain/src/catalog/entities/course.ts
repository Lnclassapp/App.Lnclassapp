import { CONTENT_STATUSES, type ContentStatus } from "../../shared/content-status.ts"
import type { Errors } from "../../shared/errors.ts"
import { presence, squish } from "./ruby-text.ts"
import { saved, Validation } from "./validation.ts"

/** Un cours, seule entité pour la lecture et l'écriture ; son nom garde sa casse. */
export class Course {
  static readonly NAME_MAX = 200
  static readonly SUBTITLE_MAX = 150

  readonly #id: number | null
  readonly #slug: string | null
  readonly name: string
  readonly subtitle: string | null
  readonly levelId: number | null
  readonly seriesId: number | null
  readonly materialId: number | null
  readonly authorId: number | null
  readonly status: ContentStatus
  readonly publishedAt: Date | null
  readonly archivedAt: Date | null
  readonly content: string | null
  readonly errors: Errors

  constructor(input: {
    id?: number | null
    slug?: string | null
    name: string | null
    subtitle?: string | null
    levelId: number | null
    seriesId?: number | null
    materialId: number | null
    authorId?: number | null
    status: ContentStatus
    publishedAt?: Date | null
    archivedAt?: Date | null
    content?: string | null
  }) {
    this.#id = input.id ?? null
    this.#slug = input.slug ?? null
    this.name = squish(input.name ?? "")
    this.subtitle = presence(squish(input.subtitle ?? ""))
    this.levelId = input.levelId
    this.seriesId = input.seriesId ?? null
    this.materialId = input.materialId
    this.authorId = input.authorId ?? null
    this.status = input.status
    this.publishedAt = input.publishedAt ?? null
    this.archivedAt = input.archivedAt ?? null
    this.content = input.content ?? null
    this.errors = new Validation()
      .text("name", this.name, Course.NAME_MAX)
      .atMost("subtitle", this.subtitle, Course.SUBTITLE_MAX)
      .present("level_id", this.levelId)
      .present("material_id", this.materialId)
      .included("status", this.status, CONTENT_STATUSES).errors
  }

  /** Lever plutôt que rendre null : lire l'id ou le slug de ce qui n'est pas enregistré est une faute de programmation. */
  get id(): number {
    return saved(this.#id)
  }

  get slug(): string {
    return saved(this.#slug)
  }

  get isValid(): boolean {
    return this.errors.empty
  }

  get isPublished(): boolean {
    return this.status === "published"
  }

  /** Un cours n'a pas de parent : sa chaîne est publiée s'il l'est. */
  get isReadableChainPublished(): boolean {
    return this.isPublished
  }
}
