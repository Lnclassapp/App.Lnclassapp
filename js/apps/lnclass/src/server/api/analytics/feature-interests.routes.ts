import { FeatureInterestBody } from "#contracts/analytics/feature-interests.ts"
import { t } from "#i18n/server.ts"
import { redirectToHome } from "#server/http/authentication.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { behavior } from "./behavior.ts"

export default (router: Router): void => {
  router.post("/api/analytics/feature-interests", signedIn(), async (c) => {
    const { feature } = await readJson(c, FeatureInterestBody)
    const result = await behavior().featureInterest({ actor: c.var.actor, feature })
    if (!result.ok && result.code === "invalid") return c.body(null, 422)
    return redirectToHome(c, { notice: t("shared.navigation.more.soon") })
  })
}
