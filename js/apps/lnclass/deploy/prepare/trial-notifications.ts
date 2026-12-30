// Les notifications « nouvel exercice » et « résultat » : allumées pour le site de test, tant que l'équipe n'a rien réglé elle-même.
import { db, transaction } from "@lnclass/db"
import { ManagePushSettingsPolicy } from "@lnclass/domain/communication/policies/manage-push-settings-policy"
import { UpdatePushMotiveSetting } from "@lnclass/domain/communication/use-cases/update-push-motive-setting"
import { systemClock } from "@lnclass/domain/shared/clock"
import { PushMotiveSettingRepository } from "#server/infrastructure/communication/repositories/push-motive-setting-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { expectOk } from "./trial-copies.ts"

const MOTIVES = ["assignment_new", "result"] as const
/** L'équipe de démonstration (administration), celle qui signe aussi le seul réglage de reference/. */
const TEAM = 1
const REFERENCE_MOTIVE = "assignment_due"

/** true si les deux motifs viennent d'être allumés. Un seul réglage fait à l'écran, même éteint depuis, et on ne touche à rien. */
export async function turnOnNotifications(): Promise<boolean> {
  return transaction(async () => {
    const settings = await db().selectFrom("push_motive_settings").select("motive").where("motive", "!=", REFERENCE_MOTIVE).execute()
    const changes = await db().selectFrom("push_motive_setting_changes").select("id").limit(2).execute()
    if (settings.length > 0 || changes.length > 1) return false
    const actor = await new UserRepository().actorFor({ userId: TEAM })
    if (actor === null) throw new Error("le compte équipe de démonstration n'existe plus")
    const dependencies = { settings: new PushMotiveSettingRepository(), policy: new ManagePushSettingsPolicy(), clock: systemClock }
    const update = new UpdatePushMotiveSetting(dependencies)
    for (const motive of MOTIVES) expectOk(await update.call({ actor, motive, automatic: true }), `notification ${motive} non allumée`)
    return true
  })
}
