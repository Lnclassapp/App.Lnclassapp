import type { Essential } from "@lnclass/domain/catalog/entities/essential"
import { isHash, toArray, toText } from "@lnclass/domain/catalog/entities/ruby-text"
import { ArchiveEssential } from "@lnclass/domain/catalog/use-cases/archive-essential"
import { CorrectNotionText } from "@lnclass/domain/catalog/use-cases/correct-notion-text"
import { PublishEssential } from "@lnclass/domain/catalog/use-cases/publish-essential"
import type { Result } from "@lnclass/domain/shared/result"
import { NotionTextBody, type NotionTextModel } from "#contracts/teams/essentials.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { forbidden, notFound, sendErrors, sendResult } from "#server/http/responses.ts"
import { EssentialRepository } from "#server/infrastructure/catalog/repositories/essential-repository.ts"
import { contentDependencies, publishAll, reasonOf } from "./publish-cascade.ts"
import { done, refused } from "./taxonomy.ts"
import { textErrors } from "./text-errors.ts"

const PATH = "/api/teams/essentials/:slug"

const dependencies = () => ({ essentials: new EssentialRepository(), ...contentDependencies() })

/** Refus (leçon non publiée, transition interdite) : sa raison, et le statut affiché reste. */
function transitioned(c: AppContext, action: "publish" | "archive", result: Result<Essential | null>): Response | Promise<Response> {
  if (!result.ok && result.code === "conflict")
    return refused(c, t(`teams.essentials.transition.${reasonOf(result.errors)}`), t(`teams.essentials.transition.refused_title.${action}`))
  return sendResult(c, result, (essential) =>
    essential ? done(c, t(`teams.essentials.transition.${essential.status}`, { name: essential.name })) : notFound(c),
  )
}

function textModel({ slug, status, name }: Essential, sheet: Readonly<Record<string, unknown>>): NotionTextModel {
  const example = isHash(sheet.example) ? sheet.example : {}
  return {
    slug,
    status,
    name: name ?? "",
    remember: toText(sheet.remember),
    methodSteps: toArray(sheet.method).map(toText),
    exampleStatement: toText(example.statement),
    exampleSteps: toArray(example.steps).map(toText),
    pitfall: toText(sheet.pitfall),
  }
}

export default (router: Router): void => {
  router.patch(`${PATH}/publish`, team(), async (c) =>
    transitioned(c, "publish", await new PublishEssential(dependencies()).call({ actor: c.var.actor, slug: c.req.param("slug") })),
  )

  router.patch(`${PATH}/archive`, team(), async (c) =>
    transitioned(c, "archive", await new ArchiveEssential(dependencies()).call({ actor: c.var.actor, slug: c.req.param("slug") })),
  )

  router.patch(`${PATH}/publish-all`, team(), (c) => publishAll(c, "essential", c.req.param("slug")))

  router.get(`${PATH}/texte`, team(), async (c) => {
    const { essentials, policy } = dependencies()
    // La règle répond avant toute lecture.
    if (!policy.call({ actor: c.var.actor }).ok) return forbidden(c)
    const essential = await essentials.findBySlug({ slug: c.req.param("slug") })
    if (essential === null) return notFound(c)
    return c.json<NotionTextModel>(textModel(essential, await essentials.sheetOf({ id: essential.id })))
  })

  router.patch(`${PATH}/texte`, team(), async (c) => {
    const input = await readJson(c, NotionTextBody)
    const result = await new CorrectNotionText(dependencies()).call({
      actor: c.var.actor,
      slug: c.req.param("slug"),
      text: {
        name: input.name ?? "",
        remember: input.remember ?? "",
        methodSteps: input.method_steps ?? [],
        exampleStatement: input.example_statement ?? "",
        exampleSteps: input.example_steps ?? [],
        pitfall: input.pitfall ?? "",
      },
    })
    if (!result.ok && result.code === "invalid") return sendErrors(c, textErrors(result.errors, "teams.essentials.text_errors"))
    return sendResult(c, result, (essential) =>
      essential ? done(c, t("teams.essentials.update_text.updated", { name: essential.name })) : notFound(c),
    )
  })
}
