import { PinChangeInput } from "@lnclass/domain/identity/dtos/pin-change-input"
import { ChangeOwnPin } from "@lnclass/domain/identity/use-cases/change-own-pin"
import { ProfilePinBody } from "#contracts/identity/profile-pins.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { credentialDependencies, origin, ownUser, sendCredentialChange, toneOf } from "./own-profile.ts"

export default (router: Router): void => {
  // Rien à préremplir : la route ne porte que le droit d'ouvrir la fenêtre.
  router.get("/api/profile/pin/edit", signedIn(), (c) => c.json({}))

  router.on(["PATCH", "PUT"], "/api/profile/pin", signedIn(), async (c) => {
    const { actor, session } = c.var
    const body = await readJson(c, ProfilePinBody)
    const dto = new PinChangeInput({
      currentPin: body.current_pin ?? null,
      pin: body.pin ?? null,
      pinConfirmation: body.pin_confirmation ?? null,
      ...origin(c),
    })
    const result = await new ChangeOwnPin(credentialDependencies()).call({ actor, user: await ownUser(actor), session, dto })
    return sendCredentialChange(c, result, {
      input: dto,
      modelKey: PinChangeInput.modelKey,
      alerts: { current_pin: "incorrect" },
      changed: toneOf(actor, "identity.profile_pins.update.changed"),
    })
  })
}
