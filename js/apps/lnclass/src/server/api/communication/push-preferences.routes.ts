import { PushSubscriptionPolicy } from "@lnclass/domain/communication/policies/push-subscription-policy"
import { PostponePushInvitation } from "@lnclass/domain/communication/use-cases/postpone-push-invitation"
import { TurnOffPush } from "@lnclass/domain/communication/use-cases/turn-off-push"
import { TurnOnPush } from "@lnclass/domain/communication/use-cases/turn-on-push"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Result } from "@lnclass/domain/shared/result"
import { PUSH_INTENTS, type PushIntent, PushPreferenceBody, type PushPreferenceReply } from "#contracts/communication/push-preferences.ts"
import { readJson } from "#server/http/body.ts"
import type { Router, SignedInEnv } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { PushPreferenceRepository } from "#server/infrastructure/communication/repositories/push-preference-repository.ts"
import { PushSubscriptionRepository } from "#server/infrastructure/communication/repositories/push-subscription-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"

const SHOWN = { turn_off: "off", turn_on: "on", postpone: null } as const satisfies Record<PushIntent, PushPreferenceReply["state"]>

export default (router: Router): void => {
  router.on(["PATCH", "PUT"], "/api/push_preference", roles("student", "teacher"), async (c) => {
    const { intent } = await readJson(c, PushPreferenceBody)
    const known = PUSH_INTENTS.find((candidate) => candidate === intent)
    if (!known) return c.body(null, 422)
    // L'état est dit par l'action, pas relu.
    return sendResult(c, await run(c.var, known), (): PushPreferenceReply => ({ state: SHOWN[known] }))
  })
}

function run({ actor, session }: SignedInEnv["Variables"], intent: PushIntent): Promise<Result> {
  const deps = { users: new UserRepository(), preferences: new PushPreferenceRepository(), policy: new PushSubscriptionPolicy() }
  if (intent === "turn_on") return new TurnOnPush(deps).call({ actor })
  if (intent === "postpone") return new PostponePushInvitation({ ...deps, clock: systemClock }).call({ actor })
  const subscriptions = new PushSubscriptionRepository()
  return new TurnOffPush({ ...deps, subscriptions, clock: systemClock, eventLog: new EventLogRepository() }).call({
    actor,
    sessionId: session.id,
  })
}
