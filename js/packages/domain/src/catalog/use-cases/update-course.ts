import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { CourseInput } from "../dtos/course-input.ts"
import { Course } from "../entities/course.ts"
import { LevelAudience } from "../entities/level-audience.ts"
import { courseKey } from "../ports/course-repository-port.ts"
import { type CourseTaxonomyIds, type CourseWriting, CreateCourse } from "./create-course.ts"
import { authorize } from "./team-action.ts"

/** L'équipe modifie un cours ; slug, statut, auteur et dates restent. */
export class UpdateCourse {
  readonly #deps: CourseWriting

  constructor(deps: CourseWriting) {
    this.#deps = deps
  }

  /** → le cours | forbidden | not_found | invalid | conflict { name: ["taken"] } ou { level_slug: ["assigned_elsewhere"] } */
  async call({ actor, slug, dto }: { actor: Actor | null; slug: string; dto: CourseInput }): Promise<Result<Course>> {
    const { courses, taxonomy, policy } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const current = await courses.findBySlug({ slug })
    if (current === null) return failure("not_found")
    if (!dto.errors.empty) return failure("invalid", dto.errors.toRecord())

    const ids = CreateCourse.taxonomyIds({ dto, lookup: await taxonomy.lookup() })
    if (!ids.ok) return ids

    // ADR-0075 : un niveau ou une série qui sortirait de son niveau une classe assignée est refusé, sans rien écrire.
    if (isMoved(current, ids.value) && !(await this.#coversAll(current.id, ids.value))) {
      return failure("conflict", { level_slug: ["assigned_elsewhere"] })
    }

    const own = courseKey(current.name, current)
    if (await CreateCourse.isNameTaken(courses, courseKey(dto.name, ids.value), { except: own })) return CreateCourse.nameTaken()

    return courses.update({
      course: new Course({
        id: current.id,
        slug: current.slug,
        status: current.status,
        authorId: current.authorId,
        publishedAt: current.publishedAt,
        archivedAt: current.archivedAt,
        name: dto.name,
        subtitle: dto.subtitle,
        content: dto.content,
        ...ids.value,
      }),
    })
  }

  /** Chaque classe où un exercice du cours est assigné reste couverte par le nouveau couple, comme à l'assignation. */
  async #coversAll(id: number, { levelId, seriesId }: CourseTaxonomyIds): Promise<boolean> {
    const pairs = await this.#deps.courses.assignedClassroomLevels({ id })
    return pairs.every((pair) => new LevelAudience({ pairs: [pair] }).covers({ levelId, seriesId }))
  }
}

/** Seuls le niveau et la série comptent : la matière change librement (ADR-0075 §4). */
const isMoved = (current: Course, ids: CourseTaxonomyIds): boolean => current.levelId !== ids.levelId || current.seriesId !== ids.seriesId
