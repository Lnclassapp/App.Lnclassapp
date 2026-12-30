import type { Actor } from "../../identity/entities/actor.ts"
import { type Failure, failure, type Result, success } from "../../shared/result.ts"
import type { CourseInput } from "../dtos/course-input.ts"
import { Course } from "../entities/course.ts"
import type { Level } from "../entities/level.ts"
import type { Series } from "../entities/series.ts"
import type { TaxonomyLookup } from "../entities/taxonomy-lookup.ts"
import { type CourseKey, type CourseRepositoryPort, courseKey } from "../ports/course-repository-port.ts"
import type { TaxonomyRepositoryPort } from "../ports/taxonomy-repository-port.ts"
import { authorize, type TeamPolicy } from "./team-action.ts"

export type CourseTaxonomyIds = { levelId: number; seriesId: number | null; materialId: number }
export type CourseWriting = { courses: CourseRepositoryPort; taxonomy: TaxonomyRepositoryPort; policy: TeamPolicy }

/** L'équipe crée un cours en brouillon, dont elle est l'autrice. */
export class CreateCourse {
  readonly #deps: CourseWriting

  constructor(deps: CourseWriting) {
    this.#deps = deps
  }

  /** Faits du référentiel d'un cours saisi, partagés avec UpdateCourse. Refus : invalid { <champ>_slug: ["inclusion" | "not_allowed"] }. */
  static taxonomyIds({ dto, lookup }: { dto: CourseInput; lookup: TaxonomyLookup }): Result<CourseTaxonomyIds> {
    const level = dto.levelSlug === null ? null : lookup.level(dto.levelSlug)
    const material = lookup.materials.find((item) => item.slug === dto.materialSlug) ?? null
    const series = dto.seriesSlug === null ? null : lookup.findSeries(dto.seriesSlug)
    const wrongSeries = seriesError(dto.seriesSlug, series, level, lookup)
    if (level === null || material === null || wrongSeries !== null) {
      return failure("invalid", {
        ...(level === null && { level_slug: ["inclusion"] }),
        ...(material === null && { material_slug: ["inclusion"] }),
        ...(wrongSeries !== null && { series_slug: [wrongSeries] }),
      })
    }
    return success({ levelId: level.id, seriesId: series?.id ?? null, materialId: material.id })
  }

  /**
   * Un nom qui ne diffère d'un autre, au même niveau, dans la même matière et la même série, que par la casse, les accents ou les
   * espaces, est pris. L'index unique de la table reste le dernier rempart (conflict).
   */
  static async isNameTaken(courses: CourseRepositoryPort, key: CourseKey, { except = null }: { except?: CourseKey | null } = {}) {
    return key !== except && (await courses.existingKeys()).has(key)
  }

  static nameTaken(): Failure {
    return failure("conflict", { name: ["taken"] })
  }

  /** → le cours | forbidden | invalid | conflict { name: ["taken"] } */
  async call({ actor, dto }: { actor: Actor | null; dto: CourseInput }): Promise<Result<Course>> {
    const { courses, taxonomy, policy } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed
    if (!dto.errors.empty) return failure("invalid", dto.errors.toRecord())

    const ids = CreateCourse.taxonomyIds({ dto, lookup: await taxonomy.lookup() })
    if (!ids.ok) return ids
    if (await CreateCourse.isNameTaken(courses, courseKey(dto.name, ids.value))) return CreateCourse.nameTaken()

    return courses.create({
      course: new Course({
        name: dto.name,
        subtitle: dto.subtitle,
        content: dto.content,
        status: "draft",
        authorId: allowed.value.userId,
        ...ids.value,
      }),
    })
  }
}

/** Une série est facultative ; donnée, elle doit exister et être ouverte au niveau, s'il est connu. */
function seriesError(slug: string | null, series: Series | null, level: Level | null, lookup: TaxonomyLookup) {
  if (slug === null) return null
  if (series === null) return "inclusion"
  return level !== null && !lookup.isPair(level.id, series.id) ? "not_allowed" : null
}
