import { PrintSchoolPostersPolicy } from "@lnclass/domain/classroom/policies/print-school-posters-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { School } from "@lnclass/domain/school/entities/school"
import type { SchoolPostersModel } from "#contracts/classroom/school-posters.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { PosterQuery } from "#server/infrastructure/classroom/queries/poster-query.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { posterCard } from "./classroom-link.ts"

export default (router: Router): void => {
  const audience = roles("teacher", "school_admin", "team")
  router.get("/api/schools/:school_public_id/posters", audience, async (c) =>
    show(c, c.var.actor, await new SchoolRepository().findByPublicId({ publicId: c.req.param("school_public_id") })),
  )
  // Sans identifiant dans l'adresse (la direction), l'établissement est celui du compte connecté.
  router.get("/api/school-admin/posters", audience, async (c) => {
    const { schoolId } = c.var.actor
    return show(c, c.var.actor, schoolId === null ? null : await new SchoolRepository().findById({ id: schoolId }))
  })
}

async function show(c: AppContext, actor: Actor, school: School | null): Promise<Response> {
  if (school === null) return notFound(c)
  return sendResult(c, new PrintSchoolPostersPolicy().call({ actor, school }), async (): Promise<SchoolPostersModel> => {
    const posters = school.id === null ? [] : await new PosterQuery().forSchool({ schoolId: school.id })
    return {
      schoolName: school.name,
      backHref: actor.isTeam ? `/teams/schools/${school.publicId}` : "/school-admin/school",
      posters: posters.map((poster) => posterCard(c, poster)),
    }
  })
}
