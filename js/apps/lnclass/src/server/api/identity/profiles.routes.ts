import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { Ambassador } from "@lnclass/domain/identity/entities/ambassador"
import type { ProfileModel, PushRowModel } from "#contracts/identity/profiles.ts"
import { config } from "#server/config.ts"
import { lnclassApp, userAgent } from "#server/http/client.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { PushInvitationQuery } from "#server/infrastructure/communication/queries/push-invitation-query.ts"
import { ReferralQuery } from "#server/infrastructure/identity/queries/referral-query.ts"
import { accountPhotoUrl } from "./account-photo-url.ts"
import { ownProfile } from "./own-profile.ts"

async function pushRow(studentId: number, agent: string): Promise<PushRowModel | null> {
  const vapidKey = config().push.publicKey
  if (vapidKey === null) return null
  const state = await new PushInvitationQuery().profileState({ studentId, shell: lnclassApp(agent) !== null })
  return state === "hidden" ? null : { vapidKey, state }
}

async function ambassadorOf({ userId, schoolId }: Actor): Promise<number | null> {
  const referral = await new ReferralQuery().call({ teacherId: userId, schoolId })
  return referral && Ambassador.isAmbassador(referral) ? referral.referredCount : null
}

async function profileOf(actor: Actor, agent: string): Promise<ProfileModel> {
  const profile = await ownProfile(actor)
  const { publicId, displayName, photoVersion, groupedContact, registeredOn, classroomName, schoolName, teamRole } = profile
  const account = { displayName, photoUrl: accountPhotoUrl(publicId, photoVersion), groupedContact, registeredOn }
  switch (actor.role) {
    case "student":
      return { ...account, role: "student", publicId, classroomName, schoolName, push: await pushRow(actor.userId, agent) }
    case "teacher":
      return {
        ...account,
        role: "teacher",
        materialNames: profile.materials.map(({ name }) => name),
        ambassadorOf: await ambassadorOf(actor),
      }
    case "school_admin":
      return { ...account, role: "school_admin", schoolName }
    case "team":
      return { ...account, role: "team", teamRole }
  }
}

export default (router: Router): void => {
  router.get("/api/profile", signedIn(), async (c) => c.json<ProfileModel>(await profileOf(c.var.actor, userAgent(c))))
}
