import type { RevisionSheetsModel } from "#contracts/catalog/revision-sheets.ts"
import { queryParam } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { StudentAudienceQuery } from "#server/infrastructure/catalog/queries/student-audience-query.ts"
import { StudentRevisionSheetsQuery } from "#server/infrastructure/catalog/queries/student-revision-sheets-query.ts"

export default (router: Router): void => {
  // « Plus » de l'élève : les leçons publiées de son niveau qui ont une fiche.
  router.get("/api/student/fiches", roles("student"), async (c) => {
    const audience = await new StudentAudienceQuery().call({ studentId: c.var.actor.userId })
    const { rows, page, pages } = await new StudentRevisionSheetsQuery().call({ audience, page: queryParam(c, "page") ?? null })
    return c.json<RevisionSheetsModel>({ sheets: rows, page, pages })
  })
}
