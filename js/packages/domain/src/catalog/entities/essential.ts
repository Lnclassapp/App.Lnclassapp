import { CONTENT_STATUSES, type ContentStatus } from "../../shared/content-status.ts"
import type { Errors } from "../../shared/errors.ts"
import { presence, squish } from "./ruby-text.ts"
import { Validation } from "./validation.ts"

/** Une fiche essentielle d'un cours ; lisible si elle et son cours sont publiés. */
export class Essential {
  static readonly NAME_MAX = 150
  static readonly SUBTITLE_MAX = 150

  readonly id: number
  readonly slug: string
  readonly name: string | null
  readonly subtitle: string | null
  readonly courseId: number | null
  readonly position: number | null
  readonly authorId: number | null
  readonly status: ContentStatus
  readonly publishedAt: Date | null
  readonly archivedAt: Date | null
  readonly courseStatus: ContentStatus | null
  readonly errors: Errors

  constructor(input: {
    id: number
    slug: string
    name: string | null
    subtitle?: string | null
    courseId: number | null
    position?: number | null
    authorId?: number | null
    status: ContentStatus
    publishedAt?: Date | null
    archivedAt?: Date | null
    courseStatus?: ContentStatus | null
  }) {
    this.id = input.id
    this.slug = input.slug
    this.name = input.name === null ? null : squish(input.name)
    this.subtitle = presence(squish(input.subtitle ?? ""))
    this.courseId = input.courseId
    this.position = input.position ?? null
    this.authorId = input.authorId ?? null
    this.status = input.status
    this.publishedAt = input.publishedAt ?? null
    this.archivedAt = input.archivedAt ?? null
    this.courseStatus = input.courseStatus ?? null
    this.errors = new Validation()
      .text("name", this.name, Essential.NAME_MAX)
      .atMost("subtitle", this.subtitle, Essential.SUBTITLE_MAX)
      .present("course_id", this.courseId)
      .included("status", this.status, CONTENT_STATUSES).errors
  }

  get isValid(): boolean {
    return this.errors.empty
  }

  get isPublished(): boolean {
    return this.status === "published"
  }

  get isCoursePublished(): boolean {
    return this.courseStatus === "published"
  }

  get isReadableChainPublished(): boolean {
    return this.isPublished && this.isCoursePublished
  }
}
