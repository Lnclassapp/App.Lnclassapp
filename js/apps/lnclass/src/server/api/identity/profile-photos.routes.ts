import { type PhotoFile, ProfilePhotoInput } from "@lnclass/domain/identity/dtos/profile-photo-input"
import { ChangeOwnPhoto } from "@lnclass/domain/identity/use-cases/change-own-photo"
import { RemoveOwnPhoto } from "@lnclass/domain/identity/use-cases/remove-own-photo"
import type { EditProfilePhotoModel } from "#contracts/identity/profile-photos.ts"
import { t } from "#i18n/server.ts"
import { FILE_BODY_BYTES, limitBody, mediaType, readMultipart } from "#server/http/body.ts"
import { clientIp } from "#server/http/client.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { sendResult } from "#server/http/responses.ts"
import { ProfilePhotoStore } from "#server/infrastructure/identity/repositories/profile-photo-store.ts"
import { accountPhotoUrl } from "./account-photo-url.ts"
import { ownProfile, ownUser, saved, selfDependencies, toneOf } from "./own-profile.ts"

const dependencies = () => ({ ...selfDependencies(), photos: new ProfilePhotoStore() })

/** Seul un vrai fichier compte : un texte, ou un formulaire envoyé sans fichier (du JSON), vaut une absence de fichier. */
async function uploadedPhoto(c: AppContext): Promise<PhotoFile | null> {
  const file = mediaType(c) === "multipart/form-data" ? (await readMultipart(c)).file("photo") : null
  return file && { size: file.bytes.length, read: () => file.bytes }
}

export default (router: Router): void => {
  router.get("/api/profile/photo/edit", signedIn(), async (c) => {
    const { publicId, displayName, photoVersion } = await ownProfile(c.var.actor)
    return c.json<EditProfilePhotoModel>({ displayName, photoUrl: accountPhotoUrl(publicId, photoVersion) })
  })

  router.on(["PATCH", "PUT"], "/api/profile/photo", signedIn(), limitBody(FILE_BODY_BYTES), async (c) => {
    const { actor } = c.var
    const dto = new ProfilePhotoInput({ photo: await uploadedPhoto(c) })
    const result = await new ChangeOwnPhoto(dependencies()).call({ actor, user: await ownUser(actor), dto, ip: clientIp(c) })
    return sendResult(c, result, () => saved(c, toneOf(actor, "identity.profile_photos.update.changed")), { input: dto })
  })

  router.delete("/api/profile/photo", signedIn(), async (c) => {
    const { actor } = c.var
    const result = await new RemoveOwnPhoto(dependencies()).call({ actor, user: await ownUser(actor), ip: clientIp(c) })
    return sendResult(c, result, (removed) =>
      removed
        ? saved(c, toneOf(actor, "identity.profile_photos.destroy.removed"))
        : saved(c, t("identity.profile_photos.destroy.nothing_to_remove"), "info"),
    )
  })
}
