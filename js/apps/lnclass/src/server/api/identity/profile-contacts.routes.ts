import { ContactChangeInput } from "@lnclass/domain/identity/dtos/contact-change-input"
import { ChangeOwnContact } from "@lnclass/domain/identity/use-cases/change-own-contact"
import { ProfileContactBody } from "#contracts/identity/profile-contacts.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { credentialDependencies, origin, ownUser, sendCredentialChange, toneOf } from "./own-profile.ts"

export default (router: Router): void => {
  // Rien à préremplir : la route ne porte que le droit d'ouvrir la fenêtre.
  router.get("/api/profile/contact/edit", signedIn(), (c) => c.json({}))

  router.on(["PATCH", "PUT"], "/api/profile/contact", signedIn(), async (c) => {
    const { actor, session } = c.var
    const body = await readJson(c, ProfileContactBody)
    const dto = new ContactChangeInput({
      currentPin: body.current_pin ?? null,
      contact: body.contact ?? null,
      contactConfirmation: body.contact_confirmation ?? null,
      ...origin(c),
    })
    const result = await new ChangeOwnContact(credentialDependencies()).call({ actor, user: await ownUser(actor), session, dto })
    return sendCredentialChange(c, result, {
      input: dto,
      modelKey: ContactChangeInput.modelKey,
      alerts: { current_pin: "incorrect", contact: "taken" },
      changed: toneOf(actor, "identity.profile_contacts.update.changed"),
    })
  })
}
