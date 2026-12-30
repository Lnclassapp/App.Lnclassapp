import type { FeatureUsage } from "@lnclass/domain/analytics/entities/feature-usage"
import { ReadCockpitPolicy } from "@lnclass/domain/analytics/policies/read-cockpit-policy"
import { FeatureUsageReadPort } from "@lnclass/domain/analytics/ports/feature-usage-read-port"
import { BuildFeatureUsage } from "@lnclass/domain/analytics/use-cases/build-feature-usage"
import { type FeaturesModel, FeaturesQuery, type FeatureUsageModel } from "#contracts/teams/cockpit/features.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { FeatureUsageReadRepository } from "#server/infrastructure/analytics/repositories/feature-usage-read-repository.ts"
import { choose, guarded, readFrame, teamOrNotFound } from "./base.ts"

const featureUsage = () => new BuildFeatureUsage({ usage: new FeatureUsageReadRepository(), policy: new ReadCockpitPolicy() })

export default (router: Router): void => {
  router.get("/api/teams/dashboard/features", signedIn(), teamOrNotFound, async (c) => {
    const query = readQuery(c, FeaturesQuery)
    const { week, model } = await readFrame(query.week)
    const population = choose(query.population, FeatureUsageReadPort.SEGMENTS, "students")
    const result = await guarded("cockpit_features", () => featureUsage().call({ actor: c.var.actor, segment: population, week }))
    if (result === null) return c.json<FeaturesModel, 500>({ ...model, population, failed: true }, 500)
    if (!result.ok) return notFound(c)
    return c.json<FeaturesModel>({ ...model, population, failed: false, usage: toModel(result.value) })
  })
}

const toModel = ({ base, from, to, rows, doors }: FeatureUsage): FeatureUsageModel => ({
  base,
  from,
  to,
  rows: rows.map(({ feature, adoption, activeDays, retention, verdict }) => ({ feature, adoption, activeDays, retention, verdict })),
  doors: [...doors],
})
