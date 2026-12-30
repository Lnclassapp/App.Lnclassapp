import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { PushMotive } from "../entities/push-motive.ts"
import { PushMotiveSetting } from "../entities/push-motive-setting.ts"
import type { ManagePushSettingsPolicy } from "../policies/manage-push-settings-policy.ts"
import type { PushMotiveSettingRepositoryPort } from "../ports/push-motive-setting-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = { settings: PushMotiveSettingRepositoryPort; policy: ManagePushSettingsPolicy; clock: Clock }

/** Un admin de l'équipe coche ou décoche la case d'un des sept motifs. */
export class UpdatePushMotiveSetting {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Le dépôt écrit le réglage et sa ligne d'historique ensemble. Refus : forbidden, invalid (motif inconnu, même forgé). */
  async call(input: { actor: Actor | null; motive: string; automatic: boolean }): Promise<Result<PushMotiveSetting>> {
    const { actor, motive, automatic } = input
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!PushMotive.isAutomatable(motive)) return failure("invalid", { motive: ["not_automatable"] })

    const at = this.#deps.clock.now()
    const { userId } = present(actor)
    await this.#deps.settings.update({ motive, automatic, by: userId, at })
    return success(new PushMotiveSetting({ motive, automatic, updatedById: userId, updatedAt: at }))
  }
}
