import { CourseInput } from "@lnclass/domain/catalog/dtos/course-input"
import type { Course } from "@lnclass/domain/catalog/entities/course"
import { ManageContentPolicy } from "@lnclass/domain/catalog/policies/manage-content-policy"
import { ArchiveCourse } from "@lnclass/domain/catalog/use-cases/archive-course"
import { CreateCourse } from "@lnclass/domain/catalog/use-cases/create-course"
import { DeleteCourse } from "@lnclass/domain/catalog/use-cases/delete-course"
import { PublishCourse } from "@lnclass/domain/catalog/use-cases/publish-course"
import { UpdateCourse } from "@lnclass/domain/catalog/use-cases/update-course"
import type { Result } from "@lnclass/domain/shared/result"
import {
  CourseBody,
  type CourseCreated,
  type CourseDeletionModel,
  type CourseOptions,
  type EditCourseModel,
  type NewCourseModel,
} from "#contracts/teams/courses.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { ReferentialOptionsQuery, type ReferentialOptionsRow } from "#server/infrastructure/catalog/queries/referential-options-query.ts"
import { CourseRepository } from "#server/infrastructure/catalog/repositories/course-repository.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { contentDependencies, publishAll } from "./publish-cascade.ts"
import { done } from "./taxonomy.ts"

const PATH = "/api/teams/courses"

const journaled = () => ({ courses: new CourseRepository(), ...contentDependencies() })
const writing = () => ({ courses: new CourseRepository(), taxonomy: new TaxonomyRepository(), policy: new ManageContentPolicy() })

const optionsModel = ({ levels, seriesByLevel, materials }: ReferentialOptionsRow): CourseOptions => ({
  levels: levels.map(({ slug, name }) => ({ slug, name })),
  seriesGroups: levels.flatMap(({ id, name }) => {
    const series = seriesByLevel.get(id)
    return series ? [{ level: name, series: series.map((item) => ({ slug: item.slug, name: item.name })) }] : []
  }),
  materials: materials.map(({ slug, name }) => ({ slug, name })),
})

const slugOf = (rows: readonly { id: number; slug: string }[], id: number | null): string | null =>
  rows.find((row) => row.id === id)?.slug ?? null

async function courseInput(c: AppContext): Promise<CourseInput> {
  const { name, subtitle, level_slug, series_slug, material_slug, content } = await readJson(c, CourseBody)
  return new CourseInput({ name, subtitle, levelSlug: level_slug, seriesSlug: series_slug, materialSlug: material_slug, content })
}

/** Refusée (déjà dans cet état) : la raison, et la page se relit pour montrer le statut actuel. */
async function transitioned(c: AppContext, slug: string, result: Result<Course | null>): Promise<Response> {
  if (!result.ok && result.code === "conflict") {
    const course = await new CourseRepository().findBySlug({ slug })
    if (course === null) return notFound(c)
    const message = t("teams.courses.transition.refused", { name: course.name })
    return c.json({ flash: { kind: "alert", message }, refresh: true }, 422)
  }
  return sendResult(c, result, (course) =>
    course ? done(c, t(`teams.courses.transition.${course.status}`, { name: course.name })) : notFound(c),
  )
}

export default (router: Router): void => {
  router.get(`${PATH}/new`, team(), async (c) =>
    c.json<NewCourseModel>({ options: optionsModel(await new ReferentialOptionsQuery().call()) }),
  )

  router.post(PATH, team(), async (c) => {
    const dto = await courseInput(c)
    const result = await new CreateCourse(writing()).call({ actor: c.var.actor, dto })
    const created = (course: Course | null) =>
      course === null
        ? notFound(c)
        : {
            ...({ slug: course.slug } satisfies CourseCreated),
            flash: flashOf({ notice: t("teams.courses.create.created", { name: course.name }) }),
          }
    return sendResult(c, result, created, { input: dto })
  })

  router.get(`${PATH}/:slug/edit`, team(), async (c) => {
    const course = await new CourseRepository().findBySlug({ slug: c.req.param("slug") })
    if (course === null) return notFound(c)
    const options = await new ReferentialOptionsQuery().call()
    const { slug, status, name, subtitle, content } = course
    return c.json<EditCourseModel>({
      slug,
      status,
      values: {
        name,
        subtitle,
        level_slug: slugOf(options.levels, course.levelId),
        series_slug: slugOf([...options.seriesByLevel.values()].flat(), course.seriesId),
        material_slug: slugOf(options.materials, course.materialId),
        content: content ?? "",
      },
      options: optionsModel(options),
    })
  })

  router.on(["PATCH", "PUT"], `${PATH}/:slug`, team(), async (c) => {
    const dto = await courseInput(c)
    const result = await new UpdateCourse(writing()).call({ actor: c.var.actor, slug: c.req.param("slug"), dto })
    return sendResult(c, result, (course) => (course ? done(c, t("teams.courses.update.updated", { name: course.name })) : notFound(c)), {
      input: dto,
    })
  })

  router.patch(`${PATH}/:slug/publish`, team(), async (c) => {
    const slug = c.req.param("slug")
    return transitioned(c, slug, await new PublishCourse(journaled()).call({ actor: c.var.actor, slug }))
  })

  router.patch(`${PATH}/:slug/archive`, team(), async (c) => {
    const slug = c.req.param("slug")
    return transitioned(c, slug, await new ArchiveCourse(journaled()).call({ actor: c.var.actor, slug }))
  })

  router.patch(`${PATH}/:slug/publish-all`, team(), (c) => publishAll(c, "course", c.req.param("slug")))

  // Le refus se montre dès l'ouverture si des élèves se sont servis de la leçon.
  router.get(`${PATH}/:slug/deletion`, team(), async (c) => {
    const courses = new CourseRepository()
    const course = await courses.findBySlug({ slug: c.req.param("slug") })
    if (course === null) return notFound(c)
    const { isAny } = await courses.studentActivity({ id: course.id })
    return c.json<CourseDeletionModel>({ slug: course.slug, name: course.name, refused: isAny })
  })

  // La page de la leçon n'existe plus : retour au catalogue. Une activité apparue depuis l'ouverture refuse, dans la même fenêtre.
  router.delete(`${PATH}/:slug`, team(), async (c) => {
    const slug = c.req.param("slug")
    const result = await new DeleteCourse(journaled()).call({ actor: c.var.actor, slug })
    if (!result.ok && result.code === "conflict") {
      const course = await new CourseRepository().findBySlug({ slug })
      // Refusée puis supprimée par un autre membre avant cette relecture : il n'y a plus rien à montrer.
      if (course === null) return notFound(c)
      const message = t("teams.courses.destroy.refused", { name: course.name })
      return c.json({ flash: { kind: "alert", message }, refused: true }, 422)
    }
    return sendResult(c, result, ({ name }) => redirectTo(c, "/courses", { notice: t("teams.courses.destroy.deleted", { name }) }))
  })
}
