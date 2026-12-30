import { toText } from "@lnclass/domain/catalog/entities/ruby-text"
import { ReadOwnLevelPolicy } from "@lnclass/domain/catalog/policies/read-own-level-policy"
import { ReadPublishedPolicy } from "@lnclass/domain/catalog/policies/read-published-policy"
import { CheckPractice } from "@lnclass/domain/catalog/use-cases/check-practice"
import { systemClock } from "@lnclass/domain/shared/clock"
import { PracticeBody, type PracticeChecked, type PracticeRefused } from "#contracts/catalog/practice-checks.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { MINUTE_MS, perAccount, rateLimit } from "#server/http/rate-limit.ts"
import { sendResult } from "#server/http/responses.ts"
import { isSubscriptionRequired, redirectSubscriptionRequired } from "#server/http/visit-session.ts"
import { StudentAccessQuery } from "#server/infrastructure/billing/queries/student-access-query.ts"
import { StudentAudienceQuery } from "#server/infrastructure/catalog/queries/student-audience-query.ts"
import { EssentialRepository } from "#server/infrastructure/catalog/repositories/essential-repository.ts"
import { practiceResponses } from "./practice-responses.ts"
import { checkModel } from "./revision-model.ts"

const TEXTS = "catalog.revision_sheets.practice"

/** Juge la saisie sans rien écrire. limited : trop d'essais ; l'accès est jugé comme d'habitude (404 hors niveau), le verdict est jeté. */
async function check(c: AppContext, { limited }: { limited: boolean }): Promise<Response> {
  const { actor } = c.var
  if (!actor) throw new Error("un entraînement demande un compte connecté")
  const courseSlug = c.req.param("course_slug") ?? ""
  const { digest, answers } = await readJson(c, PracticeBody)
  const result = await new CheckPractice({
    notions: new EssentialRepository(),
    policy: new ReadPublishedPolicy(),
    levelPolicy: new ReadOwnLevelPolicy(),
    access: new StudentAccessQuery(),
    clock: systemClock,
  }).call({
    actor,
    audience: actor.isStudent ? await new StudentAudienceQuery().call({ studentId: actor.userId }) : null,
    courseSlug,
    notionSlug: c.req.param("slug") ?? "",
    digest: toText(digest),
    responses: practiceResponses(answers),
  })
  if (!result.ok && result.code === "conflict") return refuse(c, "changed", 409, t(`${TEXTS}.changed`))
  if (!result.ok && isSubscriptionRequired(result)) {
    // Le chemin de retour va en session ; le refus reste dans le cadre de l'exercice, avec son lien.
    redirectSubscriptionRequired(c, { returnTo: `/courses/${courseSlug}` })
    return refuse(c, "subscription_required", 402, t("billing.subscription_required"))
  }
  return sendResult(c, result, (value) =>
    limited
      ? refuse(c, "rate_limited", 429, t(`${TEXTS}.rate_limited`))
      : c.json<PracticeChecked>({ state: "checked", check: checkModel(value) }),
  )
}

const refuse = (c: AppContext, state: PracticeRefused["state"], status: 402 | 409 | 429, message: string): Response =>
  c.json<PracticeRefused>({ state, errors: { base: [message] } }, status)

export default (router: Router): void => {
  router.post(
    "/api/courses/:course_slug/notions/:slug/practice_check",
    signedIn(),
    // Par compte, pas par adresse : une classe entière partage la sienne.
    rateLimit({
      to: 30,
      withinMs: MINUTE_MS,
      scope: "catalog/practice_checks",
      by: perAccount,
      refuse: (c) => check(c, { limited: true }),
    }),
    (c) => check(c, { limited: false }),
  )
}
