import type { PendingAccountModel } from "#contracts/identity/pending-accounts.ts"
import { queryParam } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { HOME_PATHS } from "#server/http/paths.ts"
import { redirectTo } from "#server/http/responses.ts"
import { StudentArchiveQuery } from "#server/infrastructure/classroom/queries/student-archive-query.ts"
import { JoinRequestsQuery } from "#server/infrastructure/school/queries/join-requests-query.ts"
import { schoolJoinModel } from "./pending-school-joins.routes.ts"

const waiting = (who: Extract<PendingAccountModel, { stage: "waiting" }>["who"]): PendingAccountModel => ({
  stage: "waiting",
  who,
  errors: {},
})

/** L'écran de sortie d'un compte sans accueil ; seul un enseignant rattaché qui avait une demande est renvoyé chez lui. */
export default (router: Router): void => {
  router.get("/api/account/pending", signedIn({ pending: true }), async (c) => {
    const { role, userId, schoolId } = c.var.actor
    if (role === "student")
      return c.json(waiting((await new StudentArchiveQuery().any({ studentId: userId })) ? "former_student" : "student"))
    if (role !== "teacher") return c.json(waiting("other"))

    const request = await new JoinRequestsQuery().statusFor({ teacherId: userId })
    // Sans JavaScript, la recherche revient ici en GET.
    // Une demande en attente ne retient personne : la confirmation d'un collègue est facultative.
    if (schoolId === null) return c.json(await schoolJoinModel(request, null, queryParam(c, "school_q")))
    // Confirmé ou rattaché depuis, il n'a plus rien à attendre ici.
    if (request) return redirectTo(c, HOME_PATHS.teacher_home)
    return c.json(waiting("teacher"))
  })
}
