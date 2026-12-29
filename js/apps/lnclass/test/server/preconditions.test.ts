import { describe, expect, it } from "vitest"
import { homePath } from "#server/http/authentication.ts"
import type { AppContext } from "#server/http/env.ts"
import { perAccount } from "#server/http/rate-limit.ts"

/** Une route mal gardée : personne n'est connecté. */
const nobody = { var: { actor: null, session: null } } as unknown as AppContext

describe("une route qui a oublié sa garde échoue au lieu de continuer", () => {
  it("homePath sans session", async () => {
    await expect(homePath(nobody)).rejects.toThrow("homePath demande une session")
  })

  it("perAccount sans compte : jamais un compteur commun à tous les inconnus", () => {
    expect(() => perAccount(nobody)).toThrow("perAccount demande un compte connecté")
  })
})
